import { createContext } from "react";
import { safeLocalStorage } from "../../utils/storage";
import type { Language } from "../../i18n/types";
import type { CanonicalTutorialModule } from "./tutorialTypes";

export const ALL_CANONICAL_TUTORIAL_MODULES: CanonicalTutorialModule[] = [
  "BASICS",
  "DEDUCTION",
  "MANIAC",
  "SPECIAL_MODES",
];

export interface TutorialModuleMeta {
  id: CanonicalTutorialModule;
  caseNumber: string;
  title: string;
  subtitle: string;
}

export const TUTORIAL_MODULES_LIST: TutorialModuleMeta[] = [
  {
    id: "BASICS",
    caseNumber: "ДЕЛО №01",
    title: "Поле 5×5 и Манёвр",
    subtitle: "Сдвиг и соседство по диагонали",
  },
  {
    id: "DEDUCTION",
    caseNumber: "ДЕЛО №02",
    title: "Улики и штамп АЛИБИ",
    subtitle: "Проверка алиби и задержание",
  },
  {
    id: "MANIAC",
    caseNumber: "ДЕЛО №03",
    title: "Почерк убийцы",
    subtitle: "Ликвидация, зачистка и конспирация",
  },
  {
    id: "SPECIAL_MODES",
    caseNumber: "ДЕЛО №04",
    title: "Оцепление и Директива «Ноль»",
    subtitle: "Кража, патруль и опрос свидетелей",
  },
];

const TUTORIAL_MODULES_LIST_EN: TutorialModuleMeta[] = [
  {
    id: "BASICS",
    caseNumber: "CASE #01",
    title: "5×5 Board & Maneuver",
    subtitle: "Shifts and diagonal adjacency",
  },
  {
    id: "DEDUCTION",
    caseNumber: "CASE #02",
    title: "Clues & ALIBI Stamp",
    subtitle: "Alibi checks and making an arrest",
  },
  {
    id: "MANIAC",
    caseNumber: "CASE #03",
    title: "The Killer's Signature",
    subtitle: "Elimination, cleanup, and disguise",
  },
  {
    id: "SPECIAL_MODES",
    caseNumber: "CASE #04",
    title: "Lockdown & Directive Zero",
    subtitle: "Theft, patrol, and witness interviews",
  },
];

export function getTutorialModulesList(lang: Language = "ru"): TutorialModuleMeta[] {
  return lang === "en" ? TUTORIAL_MODULES_LIST_EN : TUTORIAL_MODULES_LIST;
}

const isCanonicalModule = (value: string): value is CanonicalTutorialModule =>
  ALL_CANONICAL_TUTORIAL_MODULES.includes(value as CanonicalTutorialModule);

export const TutorialRewardContext = createContext<{
  profileId: string;
  claim: () => Promise<boolean>;
} | null>(null);

const rewardKey = (id: string) => `requiem_tutorial_reward_claimed:${id}`;

export const isTutorialRewardClaimed = (id?: string) =>
  Boolean(id && safeLocalStorage.getItem(rewardKey(id)) === "true");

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

export const loadAndMigrateTutorialProgress = (profileId?: string): CanonicalTutorialModule[] => {
  try {
    // Если награда уже получена ранее — все 4 модуля автоматически помечаются «ПРОЙДЕНО»
    if (isTutorialRewardClaimed(profileId)) {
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

export const markTutorialRewardClaimed = (id: string) => {
  if (id) safeLocalStorage.setItem(rewardKey(id), "true");
};
