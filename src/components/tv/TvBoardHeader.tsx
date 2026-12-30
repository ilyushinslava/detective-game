import { useTranslation } from "../../i18n/context";
import React from 'react';
import type { GameModeType, SpyPlayer } from '../../types/game';
import { GAME_MODES, GAME_MODES_META } from '../../constants/gameMeta';
import { Button } from '../ui/Button';
import { TvBoardIcons as Icons } from './TvBoardIcons';

interface TvBoardHeaderProps {
  mode: GameModeType | undefined;
  isSecretService: boolean;
  spies: SpyPlayer[];
  roundNumber: number;
  killerRoleName: string;
  detectiveRoleName: string;
  killerScore: number;
  killerTarget: number;
  detectiveScore: number;
  detectiveTarget: number;
  onOpenPause: () => void;
}

export const TvBoardHeader: React.FC<TvBoardHeaderProps> = React.memo(({
  mode,
  isSecretService,
  spies,
  roundNumber,
  killerRoleName,
  detectiveRoleName,
  killerScore,
  killerTarget,
  detectiveScore,
  detectiveTarget,
  onOpenPause,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  const modeTitle = GAME_MODES_META[mode ?? GAME_MODES.MANIAC_VS_OPERATIVE]?.title[lang]
    ?? GAME_MODES_META.SECRET_SERVICE.title[lang];
  const goalLabel = lang === 'en' ? 'Goal' : 'Цель';
  const roundLabel = lang === 'en' ? 'Round' : 'Раунд';

  return (
    <div
      data-testid="tv-board-header"
      className="neo-panel flex flex-row items-center justify-between space-x-2 sm:space-x-4 px-2.5 sm:px-4 py-1 min-h-[48px] rounded-neo-panel border-t-2 border-t-rose-500/50 shrink-0 z-10"
    >
      {/* Статусы и счета участников (строго одна строка) */}
      <div className="flex items-center space-x-2.5 sm:space-x-4 lg:space-x-5 min-w-0">
        {isSecretService ? (
          <>
            <div className="flex items-center space-x-2 min-w-0">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-accent-primary shadow-[0_0_8px_rgba(37,99,235,0.7)]" />
              <span className="text-sm sm:text-base lg:text-lg font-display font-black uppercase tracking-wider text-white whitespace-nowrap">
                {modeTitle}
              </span>
            </div>
            <div aria-hidden="true" className="h-5 w-px bg-white/15 shrink-0" />
            <div className="flex items-center space-x-1.5 text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-300 whitespace-nowrap">
              <span>{goalLabel}:</span>
              <span data-testid="tv-header-trophy-goal" className="font-mono font-black tabular-nums text-sm sm:text-base text-amber-400">
                {killerTarget}
              </span>
            </div>
            <div aria-hidden="true" className="h-5 w-px bg-white/15 shrink-0" />
            <div className="flex items-center space-x-1.5 text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-300 whitespace-nowrap">
              <span>{roundLabel}</span>
              <span data-testid="tv-header-round" className="font-mono font-black tabular-nums text-sm sm:text-base text-zinc-100">
                #{roundNumber}
              </span>
            </div>
            {spies.length > 0 && (
              <>
                <div aria-hidden="true" className="hidden sm:block h-5 w-px bg-white/15 shrink-0" />
                <span className="hidden sm:inline font-mono text-xs sm:text-sm font-bold text-zinc-400 whitespace-nowrap tabular-nums">
                  {spies.length} {g.spies.toLowerCase()}
                </span>
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center space-x-2.5 min-w-0">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-accent-danger shadow-[0_0_10px_rgba(225,29,72,0.8)] shrink-0" />
              <div className="flex items-baseline space-x-2 leading-tight whitespace-nowrap">
                <span className="text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-300 font-bold">{killerRoleName}</span>
                <span className="text-base sm:text-xl font-mono font-black tabular-nums text-rose-400">
                  {killerScore} <span className="text-xs sm:text-sm text-zinc-200 font-display font-bold uppercase tracking-wider">/ {killerTarget} {mode === GAME_MODES.THIEF_HUNT ? g.stolen : mode === GAME_MODES.LINE_UP ? g.penaltiesCaps : g.victimsCaps}</span>
                </span>
              </div>
            </div>
            <div aria-hidden="true" className="h-5 w-px bg-white/15 shrink-0" />
            <div className="flex items-center space-x-2.5 min-w-0">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-accent-primary shadow-[0_0_10px_rgba(37,99,235,0.8)] shrink-0" />
              <div className="flex items-baseline space-x-2 leading-tight whitespace-nowrap">
                <span className="text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-300 font-bold">{detectiveRoleName}</span>
                {mode === GAME_MODES.LINE_UP && (
                  <span className="text-base sm:text-xl font-mono font-black tabular-nums text-blue-400">
                    {detectiveScore} <span className="text-xs sm:text-sm text-zinc-200 font-display font-bold uppercase tracking-wider">/ {detectiveTarget} {g.penaltiesCaps}</span>
                  </span>
                )}
              </div>
            </div>
            <div aria-hidden="true" className="hidden md:block h-5 w-px bg-white/15 shrink-0" />
            <span className="hidden md:inline font-mono text-xs sm:text-sm font-bold text-zinc-400 whitespace-nowrap tabular-nums">
              {roundLabel} #{roundNumber}
            </span>
          </>
        )}
      </div>

      {/* Правый блок статус-бара: Кнопка меню паузы */}
      <div className="flex items-center justify-end shrink-0">
        <Button
          variant="secondary"
          data-tv-pause-btn="true"
          tabIndex={0}
          onClick={onOpenPause}
          className="neo-btn neo-btn-secondary min-w-0 min-h-[44px] px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-display font-bold uppercase tracking-wide sm:tracking-wider space-x-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/90 focus:scale-105 focus:border-white focus:shadow-[0_0_20px_rgba(255,255,255,0.35)]"
        >
          <Icons.Settings />
          <span>{g.pauseMenuEsc}</span>
        </Button>
      </div>
    </div>
  );
});
