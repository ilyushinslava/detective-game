// src/components/profile/ModeStatsSection.tsx
// Детальная статистика по игровым режимам и ролям (Neo-Noir)

import React from "react";
import type { DetailedGameStats, ModeStats } from "../../types/profile";
import { createDefaultDetailedStats } from "../../utils/achievementEngine";
import { getGameModeTitle } from "../../constants/gameMeta";
import { ArchiveState } from "../ui/ArchiveState";
import { useTranslation } from "../../i18n/context";
import { formatPlural, selectPlural } from "../../i18n/plural";

export interface ModeStatsSectionProps {
  stats?: DetailedGameStats;
}

interface ModeCardData {
  id: string;
  title: string;
  subtitle: string;
  modeStats: ModeStats;
  themeColor: "sapphire" | "ruby" | "slate";
}

export const ModeStatsSection: React.FC<ModeStatsSectionProps> = ({ stats }) => {
  const { t, lang } = useTranslation();
  const ms = t.profile.modeStats;
  const safeStats = stats || createDefaultDetailedStats();
  const { modes, totalOnlineMatches, totalOnlineWins, totalTvMatches, totalTvWins, flawlessVictories, fastestWinSeconds, totalShifts } = safeStats;

  const modeCards: ModeCardData[] = [
    {
      id: "MANIAC_VS_OPERATIVE",
      title: getGameModeTitle("MANIAC_VS_OPERATIVE", lang),
      subtitle: ms.subtitles.MANIAC_VS_OPERATIVE,
      modeStats: modes.MANIAC_VS_OPERATIVE,
      themeColor: "ruby",
    },
    {
      id: "THIEF_HUNT",
      title: getGameModeTitle("THIEF_HUNT", lang),
      subtitle: ms.subtitles.THIEF_HUNT,
      modeStats: modes.THIEF_HUNT,
      themeColor: "sapphire",
    },
    {
      id: "SECRET_SERVICE",
      title: getGameModeTitle("SECRET_SERVICE", lang),
      subtitle: ms.subtitles.SECRET_SERVICE,
      modeStats: modes.SECRET_SERVICE,
      themeColor: "slate",
    },
  ];

  const onlineWinRate = totalOnlineMatches > 0 ? Math.round((totalOnlineWins / totalOnlineMatches) * 100) : 0;
  const tvWinRate = totalTvMatches > 0 ? Math.round((totalTvWins / totalTvMatches) * 100) : 0;
  const totalModeMatches =
    modes.MANIAC_VS_OPERATIVE.matches +
    modes.THIEF_HUNT.matches +
    modes.SECRET_SERVICE.matches;

  return (
    <div className="flex flex-col gap-3 sm:gap-4 shrink-0">
      {totalModeMatches === 0 && (
        <ArchiveState
          compact
          variant="empty"
          title={ms.emptyTitle}
          description={ms.emptyDesc}
        />
      )}
      {/* 3 режима с разделителями и воздухом */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.08] border-y border-white/[0.08]">
        {modeCards.map((card) => {
          const total = card.modeStats.matches;
          const wins = card.modeStats.wins;
          const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;

          const isRuby = card.themeColor === "ruby";
          const isSapphire = card.themeColor === "sapphire";

          const accentBadgeClass = isRuby
            ? "border-rose-500/30 text-rose-400 bg-rose-950/20"
            : isSapphire
            ? "border-blue-500/30 text-blue-400 bg-blue-950/20"
            : "border-white/15 text-zinc-300 bg-background-surface/80";

          const barColorClass = isRuby ? "bg-rose-600" : isSapphire ? "bg-blue-600" : "bg-blue-500";

          return (
            <div
              key={card.id}
              className="flex flex-col justify-between py-3.5 sm:py-4 md:px-4 first:md:pl-1 last:md:pr-1 group"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className={`text-[11px] font-mono font-bold tabular-nums uppercase tracking-wider px-2 py-0.5 rounded-neo-badge border ${accentBadgeClass}`}>
                    {formatPlural(total, t.plurals.matches, lang)}
                  </span>
                  <span className="text-[11px] font-mono font-black tabular-nums text-zinc-300">
                    {winRate}% {ms.winsPercent}
                  </span>
                </div>

                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wide text-white mb-1">
                  {card.title}
                </h3>
                <p className="text-[11px] font-sans text-zinc-400 mb-3 leading-tight">
                  {card.subtitle}
                </p>
              </div>

              <div>
                {/* Индикатор побед */}
                <div className="w-full bg-background-main/90 h-1.5 rounded-full overflow-hidden border border-white/10 mb-2.5">
                  <div
                    className={`h-full ${barColorClass} transition-[width] duration-500`}
                    style={{ width: `${winRate}%` }}
                  />
                </div>

                {/* Серии побед и счетчики */}
                <div className="border-t border-white/[0.08] grid grid-cols-2 gap-2 pt-2.5 text-[11px] font-mono tabular-nums">
                  <div className="flex flex-col">
                    <span className="text-zinc-500 uppercase">{ms.winsLosses}</span>
                    <span className="text-zinc-200 font-bold">
                      {wins} <span className="text-zinc-500">/</span> {card.modeStats.losses}
                    </span>
                  </div>
                  <div className="flex flex-col text-right">
                    <span className="text-zinc-500 uppercase">{ms.streak}</span>
                    <span className="text-zinc-200 font-bold">
                      {card.modeStats.currentStreak} <span className="text-zinc-500">/</span> {card.modeStats.bestStreak}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Сетка дополнительных тактических показателей (2x2 / 4x1) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-white/[0.08] divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
        {/* Онлайн мультиплеер */}
        <div className="flex flex-col justify-between py-3 px-2 sm:px-3 first:lg:pl-1">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-[11px] font-mono uppercase tracking-wider">{ms.onlineNetwork}</span>
            <span className="text-[11px] font-mono tabular-nums text-blue-400 font-bold">{onlineWinRate}%</span>
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-zinc-100">
            {totalOnlineWins}{" "}
            <span className="text-[11px] font-mono text-zinc-500 font-normal">/ {formatPlural(totalOnlineMatches, t.plurals.games, lang)}</span>
          </div>
          <div className="text-[11px] font-mono text-zinc-500 mt-1">
            {ms.onlineDesc}
          </div>
        </div>

        {/* TV Party */}
        <div className="flex flex-col justify-between py-3 px-2 sm:px-3 border-l border-white/[0.08] lg:border-l-0">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-[11px] font-mono uppercase tracking-wider">{ms.tvParty}</span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-400 font-bold">{tvWinRate}%</span>
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-zinc-100">
            {totalTvWins}{" "}
            <span className="text-[11px] font-mono text-zinc-500 font-normal">/ {formatPlural(totalTvMatches, t.plurals.games, lang)}</span>
          </div>
          <div className="text-[11px] font-mono text-zinc-500 mt-1">
            {ms.tvDesc}
          </div>
        </div>

        {/* Чистая работа (без ошибок) */}
        <div className="flex flex-col justify-between py-3 px-2 sm:px-3">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-[11px] font-mono uppercase tracking-wider">{ms.flawless}</span>
            <span className="text-[11px] font-mono tabular-nums text-blue-400 font-bold">100%</span>
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-zinc-100">
            {flawlessVictories}{" "}
            <span className="text-[11px] font-mono text-zinc-500 font-normal">{selectPlural(flawlessVictories, t.plurals.wins, lang)}</span>
          </div>
          <div className="text-[11px] font-mono text-zinc-500 mt-1">
            {ms.flawlessDesc}
          </div>
        </div>

        {/* Блиц и сдвиги */}
        <div className="flex flex-col justify-between py-3 px-2 sm:px-3 border-l border-white/[0.08] lg:border-l-0 last:lg:pr-1">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-[11px] font-mono uppercase tracking-wider">{ms.blitzRecord}</span>
            <span className="text-[11px] font-mono text-amber-400 font-bold">{ms.speed}</span>
          </div>
          <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-zinc-100">
            {fastestWinSeconds !== null ? `${fastestWinSeconds} ${ms.sec}` : "—"}{" "}
            <span className="text-[11px] font-mono text-zinc-500 font-normal">({formatPlural(totalShifts, t.plurals.shifts, lang)})</span>
          </div>
          <div className="text-[11px] font-mono text-zinc-500 mt-1">
            {ms.blitzDesc}
          </div>
        </div>
      </div>
    </div>
  );
};
