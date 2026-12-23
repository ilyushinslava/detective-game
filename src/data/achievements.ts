// src/data/achievements.ts
// Реестр достижений детективной стратегии «Под подозрением» (Neo-Noir)

export type AchievementCategory =
  | "MANIAC"
  | "THIEF_HUNT"
  | "SECRET_SERVICE"
  | "STREAK"
  | "MASTERY"
  | "SPECIAL";

import type { Language } from "../i18n/types";

export interface Achievement {
  id: string;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  category: AchievementCategory;
  iconName: string;
  rewardCoins: number;
  maxProgress: number;
  secret?: boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  // --- Режим «Маньяк против оперативника» ---
  {
    id: "maniac_first_blood",
    title: "Первая кровь",
    titleEn: "First Blood",
    description: "Одержите 1 победу за Маньяка в дуэли подозреваемых",
    descriptionEn: "Win 1 match as the Maniac in a suspect duel",
    category: "MANIAC",
    iconName: "Skull",
    rewardCoins: 150,
    maxProgress: 1,
  },
  {
    id: "maniac_cold_calculation",
    title: "Холодный расчёт",
    titleEn: "Cold Calculation",
    description: "Одержите 5 побед за Маньяка, заметая следы преступления",
    descriptionEn: "Win 5 matches as the Maniac while covering your tracks",
    category: "MANIAC",
    iconName: "Target",
    rewardCoins: 400,
    maxProgress: 5,
  },
  {
    id: "operative_case_closed",
    title: "Дело закрыто",
    titleEn: "Case Closed",
    description: "Вычислите Маньяка и одержите 1 победу за Оперативника",
    descriptionEn: "Track down the Maniac and win 1 match as the Operative",
    category: "MANIAC",
    iconName: "Shield",
    rewardCoins: 150,
    maxProgress: 1,
  },
  {
    id: "operative_chief_inspector",
    title: "Главный следователь",
    titleEn: "Chief Investigator",
    description: "Раскройте серию из 5 дел оперативником",
    descriptionEn: "Solve a series of 5 cases as the Operative",
    category: "MANIAC",
    iconName: "Search",
    rewardCoins: 400,
    maxProgress: 5,
  },

  // --- Режим «Охота на вора» ---
  {
    id: "thief_night_heist",
    title: "Ночной налёт",
    titleEn: "Night Heist",
    description: "Похитите сокровища и ускользните от патрулей (1 победа)",
    descriptionEn: "Steal the treasures and evade patrols (1 win)",
    category: "THIEF_HUNT",
    iconName: "Briefcase",
    rewardCoins: 150,
    maxProgress: 1,
  },
  {
    id: "thief_shadow_phantom",
    title: "Тень в переулке",
    titleEn: "Shadow in the Alley",
    description: "Одержите 5 побед за Грабителя, виртуозно меняя маскировки",
    descriptionEn: "Win 5 matches as the Thief by masterfully switching disguises",
    category: "THIEF_HUNT",
    iconName: "Mask",
    rewardCoins: 400,
    maxProgress: 5,
  },
  {
    id: "police_iron_grip",
    title: "Железная рука",
    titleEn: "Iron Grip",
    description: "Выставьте патрули и арестуйте вора (1 победа за Полицию)",
    descriptionEn: "Deploy patrols and arrest the Thief (1 Police win)",
    category: "THIEF_HUNT",
    iconName: "Badge",
    rewardCoins: 150,
    maxProgress: 1,
  },
  {
    id: "police_curfew",
    title: "Комендантский час",
    titleEn: "Curfew",
    description: "Одержите 5 побед за Полицию, заблокировав улицы города",
    descriptionEn: "Win 5 matches as Police by locking down the city streets",
    category: "THIEF_HUNT",
    iconName: "Lock",
    rewardCoins: 400,
    maxProgress: 5,
  },

  // --- Режим «Спецслужбы» ---
  {
    id: "spy_undercover",
    title: "Агент прикрытия",
    titleEn: "Undercover Agent",
    description: "Соберите компромат и разоблачите связного (1 победа)",
    descriptionEn: "Gather intel and expose the rival contact (1 win)",
    category: "SECRET_SERVICE",
    iconName: "Eye",
    rewardCoins: 150,
    maxProgress: 1,
  },
  {
    id: "spy_double_agent",
    title: "Двойной агент",
    titleEn: "Double Agent",
    description: "Одержите 5 побед в дуэли разведок",
    descriptionEn: "Win 5 matches in the intelligence duel",
    category: "SECRET_SERVICE",
    iconName: "Fingerprint",
    rewardCoins: 450,
    maxProgress: 5,
  },
  {
    id: "spy_kompromat_master",
    title: "Магистр компромата",
    titleEn: "Intel Master",
    description: "Соберите 3 компромата и победите без единого разоблачения",
    descriptionEn: "Collect 3 intel trophies and win without being exposed",
    category: "SECRET_SERVICE",
    iconName: "Award",
    rewardCoins: 500,
    maxProgress: 1,
  },

  // --- Серии побед и мастерство ---
  {
    id: "streak_triple",
    title: "На волне фарта",
    titleEn: "Hot Streak",
    description: "Одержите 3 победы подряд в любых сценариях",
    descriptionEn: "Win 3 matches in a row across any mode",
    category: "STREAK",
    iconName: "Flame",
    rewardCoins: 300,
    maxProgress: 3,
  },
  {
    id: "streak_untouchable",
    title: "Неприкасаемый",
    titleEn: "Untouchable",
    description: "Одержите 5 побед подряд без единого поражения",
    descriptionEn: "Win 5 matches in a row without a single loss",
    category: "STREAK",
    iconName: "Crown",
    rewardCoins: 750,
    maxProgress: 5,
  },
  {
    id: "mastery_blitz",
    title: "Молниеносный удар",
    titleEn: "Lightning Strike",
    description: "Завершите победную партию быстрее чем за 60 секунд",
    descriptionEn: "Win a match in under 60 seconds",
    category: "MASTERY",
    iconName: "Zap",
    rewardCoins: 500,
    maxProgress: 1,
  },
  {
    id: "mastery_flawless",
    title: "Чистая работа",
    titleEn: "Clean Sweep",
    description: "Безупречная победа без потери улик и ложных обвинений",
    descriptionEn: "Flawless victory with no lost leads or false accusations",
    category: "MASTERY",
    iconName: "CheckCircle",
    rewardCoins: 350,
    maxProgress: 1,
  },
  {
    id: "mastery_veteran",
    title: "Ветеран Синдиката",
    titleEn: "Syndicate Veteran",
    description: "Проведите 25 расследований на доске 5x5",
    descriptionEn: "Complete 25 investigations on the 5×5 board",
    category: "MASTERY",
    iconName: "Star",
    rewardCoins: 600,
    maxProgress: 25,
  },

  // --- Специальные и сетевые операции ---
  {
    id: "special_radio_silence",
    title: "В эфире",
    titleEn: "On the Air",
    description: "Одержите 3 победы в Онлайн-мультиплеере против реальных соперников",
    descriptionEn: "Win 3 online multiplayer matches against real opponents",
    category: "SPECIAL",
    iconName: "Radio",
    rewardCoins: 500,
    maxProgress: 3,
  },
  {
    id: "special_tv_syndicate",
    title: "Диванный синдикат",
    titleEn: "Couch Syndicate",
    description: "Сыграйте хотя бы 1 партию на большом экране в режиме TV Party",
    descriptionEn: "Play at least 1 match on the big screen in TV Party mode",
    category: "SPECIAL",
    iconName: "Tv",
    rewardCoins: 300,
    maxProgress: 1,
  },
];

export function getLocalizedAchievement(
  ach: Achievement,
  lang: Language
): { title: string; description: string } {
  return lang === "en"
    ? { title: ach.titleEn, description: ach.descriptionEn }
    : { title: ach.title, description: ach.description };
}

export const ACHIEVEMENTS_MAP = new Map<string, Achievement>(
  ACHIEVEMENTS.map((a) => [a.id, a])
);
