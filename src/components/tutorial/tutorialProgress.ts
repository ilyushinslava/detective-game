import { safeLocalStorage } from "../../utils/storage";
import type { CanonicalTutorialModule } from "./tutorialTypes";

export const ALL_CANONICAL_TUTORIAL_MODULES: CanonicalTutorialModule[] = [
  "BASICS",
  "DEDUCTION",
  "MANIAC",
  "SPECIAL_MODES",
];

export const TUTORIAL_MODULES_LIST: {
  id: CanonicalTutorialModule;
  caseNumber: string;
  title: string;
  subtitle: string;
  stepsCount: number;
}[] = [
  {
    id: "BASICS",
    caseNumber: "ДЕЛО №01",
    title: "Поле 5×5 и Манёвр",
    subtitle:
      "Циклический сдвиг улиц, блокировка обратного хода (⊘ Anti-Undo) и сближение в радиус 3×3",
    stepsCount: 3,
  },
  {
    id: "DEDUCTION",
    caseNumber: "ДЕЛО №02",
    title: "Улики и штамп АЛИБИ",
    subtitle:
      "Розыгрыш карт улик из руки, синий штамп АЛИБИ, сканирование радаром 3×3 и задержание",
    stepsCount: 3,
  },
  {
    id: "MANIAC",
    caseNumber: "ДЕЛО №03",
    title: "Почерк убийцы",
    subtitle:
      "Охота в зоне поражения 3×3, ликвидация цели, уплотнение сетки и конспирация со сменой маски",
    stepsCount: 4,
  },
  {
    id: "SPECIAL_MODES",
    caseNumber: "ДЕЛО №04",
    title: "Оцепление и Директива «Ноль»",
    subtitle:
      "Кража у соседа, быстрая маска, вызов патруля с арестом и разоблачение вражеского резидента",
    stepsCount: 6,
  },
];

const isCanonicalModule = (value: string): value is CanonicalTutorialModule =>
  ALL_CANONICAL_TUTORIAL_MODULES.includes(value as CanonicalTutorialModule);

export const isTutorialRewardClaimed = (): boolean => {
  try {
    return (
      safeLocalStorage.getItem("requiem_tutorial_reward_claimed") === "true" ||
      safeLocalStorage.getItem("prime_suspect_tutorial_reward_claimed") === "true" ||
      safeLocalStorage.getItem("crime_city_tutorial_reward_claimed") === "true"
    );
  } catch {
    return false;
  }
};

export const saveTutorialProgress = (completed: CanonicalTutorialModule[]) => {
  try {
    const unique = ALL_CANONICAL_TUTORIAL_MODULES.filter((m) =>
      completed.includes(m)
    );
    safeLocalStorage.setItem(
      "requiem_tutorial_completed_modules",
      JSON.stringify(unique)
    );
    safeLocalStorage.setItem(
      "prime_suspect_completed_tutorial_modules",
      JSON.stringify(unique)
    );
  } catch {}
};

export const loadAndMigrateTutorialProgress = (): CanonicalTutorialModule[] => {
  try {
    // Если награда уже получена ранее — все 4 модуля автоматически помечаются «ПРОЙДЕНО»
    if (isTutorialRewardClaimed()) {
      const fullProgress = [...ALL_CANONICAL_TUTORIAL_MODULES];
      saveTutorialProgress(fullProgress);
      return fullProgress;
    }

    const migratedSet = new Set<CanonicalTutorialModule>();

    const canonicalRaw =
      safeLocalStorage.getItem("requiem_tutorial_completed_modules") ||
      safeLocalStorage.getItem("prime_suspect_completed_tutorial_modules");

    if (canonicalRaw) {
      const parsed = JSON.parse(canonicalRaw) as string[];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (isCanonicalModule(item)) {
            migratedSet.add(item);
          }
        }
        // Миграция с предыдущей 3-модульной схемы (MANIAC / THIEF / SECRET_SERVICE)
        if (parsed.includes("THIEF") && parsed.includes("SECRET_SERVICE")) {
          migratedSet.add("SPECIAL_MODES");
        }
      }
    }

    // Миграция со старого ключа (Legacy 7 модулей)
    const legacyRaw = safeLocalStorage.getItem("crime_city_completed_modules");
    if (legacyRaw) {
      const legacyList = JSON.parse(legacyRaw) as string[];
      if (Array.isArray(legacyList)) {
        if (legacyList.includes("BASICS")) {
          migratedSet.add("BASICS");
        }
        if (legacyList.includes("MANIAC_DETECTIVE")) {
          migratedSet.add("DEDUCTION");
        }
        if (legacyList.includes("MANIAC_KILLER") || legacyList.includes("MANIAC")) {
          migratedSet.add("MANIAC");
        }
        const hasThief =
          legacyList.includes("THIEF_ROBBER") ||
          legacyList.includes("THIEF_POLICE") ||
          legacyList.includes("THIEF");
        if (hasThief && legacyList.includes("SECRET_SERVICE")) {
          migratedSet.add("SPECIAL_MODES");
        }
      }
    }

    const finalList = ALL_CANONICAL_TUTORIAL_MODULES.filter((m) =>
      migratedSet.has(m)
    );

    if (finalList.length > 0) {
      saveTutorialProgress(finalList);
    }

    return finalList;
  } catch {
    return [];
  }
};

export const markTutorialRewardClaimed = () => {
  try {
    safeLocalStorage.setItem("requiem_tutorial_reward_claimed", "true");
    safeLocalStorage.setItem("prime_suspect_tutorial_reward_claimed", "true");
    saveTutorialProgress(ALL_CANONICAL_TUTORIAL_MODULES);
  } catch {}
};
