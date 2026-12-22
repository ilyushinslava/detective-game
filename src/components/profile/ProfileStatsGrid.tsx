import React from 'react';
import { ProfileIcons } from './ProfileIcons';

export interface ProfileStatsGridProps {
  currentMmr: number;
  winRate: number;
  totalWins: number;
  totalGames: number;
  winsDet: number;
  winsMan: number;
  lawRatio: number;
  translations: {
    rating: string;
    winrate: string;
    totalGames: string;
    gamesUnit: string;
    wins: string;
    losses: string;
    sideBalance: string;
    detective: string;
    maniac: string;
  };
}

export const ProfileStatsGrid: React.FC<ProfileStatsGridProps> = ({
  totalWins,
  totalGames,
  winsDet,
  winsMan,
  lawRatio,
  translations: p,
}) => {
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 shrink-0">
      {/* Всего игр */}
      <div className="neo-card rounded-neo-card flex flex-col justify-between p-2.5 sm:p-3.5">
        <div className="flex items-center justify-between text-zinc-400 mb-1">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">{p.totalGames}</span>
          <ProfileIcons.Shield />
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-xl sm:text-2xl font-black font-mono tabular-nums text-zinc-100 leading-none">{totalGames}</span>
          <span className="text-[11px] font-mono text-zinc-500">{p.gamesUnit}</span>
        </div>
        <div className="border-t border-white/10 flex items-center gap-1.5 text-[11px] font-mono tabular-nums mt-2 pt-1.5">
          <span className="text-zinc-300 font-bold">{p.wins} <span>{totalWins}</span></span>
          <span className="text-zinc-400">•</span>
          <span className="text-zinc-400 font-bold">{p.losses} <span>{Math.max(0, totalGames - totalWins)}</span></span>
        </div>
      </div>

      {/* Баланс сторон */}
      <div className="neo-card rounded-neo-card flex flex-col justify-between p-2.5 sm:p-3.5">
        <div className="flex items-center justify-between text-zinc-400 mb-1">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">{p.sideBalance}</span>
          <ProfileIcons.Trophy />
        </div>
        <div className="flex items-baseline justify-between font-mono tabular-nums text-xs gap-1">
          <span className="text-blue-300 font-bold">{winsDet} <span className="text-[11px] text-zinc-500">{p.detective}</span></span>
          <span className="text-rose-300 font-bold">{winsMan} <span className="text-[11px] text-zinc-500">{p.maniac}</span></span>
        </div>
        <div className="w-full bg-background-main/90 h-1.5 rounded-full mt-2 flex overflow-hidden border border-white/10">
          <div className="bg-blue-600 h-full" style={{ width: `${lawRatio}%` }} />
          <div className="bg-rose-600 h-full" style={{ width: `${100 - lawRatio}%` }} />
        </div>
      </div>
    </div>
  );
};
