// src/components/profile/AchievementsSection.tsx
// Каталог достижений игрока с фильтрами, прогрессом и наградами в CR (Neo-Noir)

import React, { useState, useMemo } from "react";
import { ACHIEVEMENTS, getLocalizedAchievement, type Achievement, type AchievementCategory } from "../../data/achievements";
import { getGameModeTitle } from "../../constants/gameMeta";
import { useTranslation } from "../../i18n/context";
import { Icons } from "../ui/Icons";
import { ArchiveState } from "../ui/ArchiveState";
import { soundManager } from "../../utils/audio";
import { triggerHaptic } from "../../utils/haptics";

export interface AchievementsSectionProps {
  unlockedAchievements?: string[];
  achievementProgress?: Record<string, number>;
}

type FilterCategory = "ALL" | AchievementCategory;

interface CategoryFilterOption {
  id: FilterCategory;
  label: string;
}

export const AchievementsSection: React.FC<AchievementsSectionProps> = ({
  unlockedAchievements = [],
  achievementProgress = {},
}) => {
  const { t, lang } = useTranslation();
  const achText = t.profile.achievements;
  const [activeCategory, setActiveCategory] = useState<FilterCategory>("ALL");

  const categoryFilters: CategoryFilterOption[] = useMemo(
    () => [
      { id: "ALL", label: achText.filters.ALL },
      { id: "MANIAC", label: achText.filters.MANIAC },
      { id: "THIEF_HUNT", label: getGameModeTitle("THIEF_HUNT", lang) },
      { id: "SECRET_SERVICE", label: getGameModeTitle("SECRET_SERVICE", lang) },
      { id: "STREAK", label: achText.filters.STREAK },
      { id: "MASTERY", label: achText.filters.MASTERY },
      { id: "SPECIAL", label: achText.filters.SPECIAL },
    ],
    [achText.filters, lang]
  );

  const unlockedSet = useMemo(() => new Set(unlockedAchievements), [unlockedAchievements]);

  // Расчет суммарной статистики по ачивкам
  const totalCount = ACHIEVEMENTS.length;
  const unlockedCount = unlockedSet.size;
  const overallPercentage = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;

  const totalCoinsEarned = useMemo(() => {
    return ACHIEVEMENTS.reduce((acc, ach) => {
      return acc + (unlockedSet.has(ach.id) ? ach.rewardCoins : 0);
    }, 0);
  }, [unlockedSet]);

  const filteredAchievements = useMemo(() => {
    if (activeCategory === "ALL") return ACHIEVEMENTS;
    return ACHIEVEMENTS.filter((a) => a.category === activeCategory);
  }, [activeCategory]);

  return (
    <div className="flex flex-col gap-3 sm:gap-4 shrink-0">
      {/* Сводка прогресса достижений */}
      <div className="flex flex-col pb-3.5 border-b border-white/[0.08] gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 rounded-neo-badge bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <circle cx="12" cy="8" r="6" />
                <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
              </svg>
            </span>
            <div className="flex flex-col">
              <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                {achText.title}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                {achText.progress
                  .replace("{unlocked}", String(unlockedCount))
                  .replace("{total}", String(totalCount))
                  .replace("{percent}", String(overallPercentage))}
              </span>
            </div>
          </div>

          {/* Заработано CR */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-neo-control bg-amber-500/10 border border-amber-500/30 text-amber-300 font-mono text-xs font-black">
            <Icons.Coin className="w-3.5 h-3.5 text-amber-400" />
            <span>+{totalCoinsEarned} CR</span>
          </div>
        </div>

        {/* Прогресс-бар общий */}
        <div className="w-full bg-background-main/90 h-2 rounded-full overflow-hidden border border-white/10">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-[width] duration-500"
            style={{ width: `${overallPercentage}%` }}
          />
        </div>
      </div>

      {/* Фильтр по категориям */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
        {categoryFilters.map((cat) => {
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                soundManager.play("tapMenu");
                triggerHaptic("light");
                setActiveCategory(cat.id);
              }}
              className={`min-h-[44px] px-3 rounded-neo-control text-[11px] sm:text-xs font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 touch-manipulation border ${
                isActive
                  ? "bg-blue-600/20 border-blue-500/50 text-white"
                  : "bg-background-surface/90 border-white/10 text-zinc-400 hover:text-white hover:border-white/25"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Плоский список достижений с разделителями */}
      <div className="flex flex-col divide-y divide-white/[0.08] border-y border-white/[0.08]">
        {filteredAchievements.length === 0 ? (
          <ArchiveState
            compact
            variant="empty"
            title={achText.emptyTitle}
            description={achText.emptyDesc}
          />
        ) : (
        filteredAchievements.map((ach: Achievement) => {
          const isUnlocked = unlockedSet.has(ach.id);
          const localizedAch = getLocalizedAchievement(ach, lang);
          const currentProgress = Math.min(
            ach.maxProgress,
            achievementProgress[ach.id] || (isUnlocked ? ach.maxProgress : 0)
          );
          const progressPercent = ach.maxProgress > 0 ? Math.round((currentProgress / ach.maxProgress) * 100) : 0;

          return (
            <div
              key={ach.id}
              className={`flex items-center justify-between py-3 sm:py-3.5 px-1 gap-3 transition-colors hover:bg-white/[0.02] ${
                isUnlocked ? "" : "opacity-85 hover:opacity-100"
              }`}
            >
              {/* Иконка статуса */}
              <div
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-neo-control flex items-center justify-center shrink-0 border ${
                  isUnlocked
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-400"
                    : "bg-background-surface/85 border-white/10 text-zinc-500"
                }`}
              >
                {isUnlocked ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-5 h-5">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                )}
              </div>

              {/* Инфо и прогресс-бар */}
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className={`text-xs sm:text-sm font-black uppercase tracking-wide leading-tight ${isUnlocked ? "text-white" : "text-zinc-300"}`}>
                    {localizedAch.title}
                  </h4>
                  <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                    {currentProgress} / {ach.maxProgress}
                  </span>
                </div>

                <p className="text-[11px] font-sans text-zinc-400 line-clamp-1 leading-snug">
                  {localizedAch.description}
                </p>

                {/* Прогресс-бар карточки */}
                <div className="w-full bg-background-main/90 h-1.5 rounded-full overflow-hidden border border-white/10 mt-0.5">
                  <div
                    className={`h-full transition-[width] duration-500 ${
                      isUnlocked ? "bg-amber-400" : "bg-blue-600"
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Бейдж награды */}
              <div className="shrink-0 flex flex-col items-end gap-1">
                {isUnlocked ? (
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-neo-badge border border-amber-500/40 bg-amber-500/10 text-amber-300">
                    {achText.completed}
                  </span>
                ) : (
                  <div className="flex items-center gap-1 text-[11px] font-mono font-black text-amber-400/90 px-2 py-0.5 rounded-neo-badge bg-background-surface/85 border border-white/10">
                    <Icons.Coin className="w-3 h-3 text-amber-400" />
                    <span>+{ach.rewardCoins}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })
        )}
      </div>
    </div>
  );
};
