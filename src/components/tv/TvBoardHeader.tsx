import { useTranslation } from "../../i18n/context";
import React from 'react';
import { SPY_COLORS, type GameModeType, type SpyPlayer } from '../../types/game';
import { GAME_MODES } from '../../constants/gameMeta';
import { Button } from '../ui/Button';
import { TvBoardIcons as Icons } from './TvBoardIcons';

interface TvBoardHeaderProps {
  mode: GameModeType | undefined;
  isSecretService: boolean;
  spies: SpyPlayer[];
  killerRoleName: string;
  detectiveRoleName: string;
  killerScore: number;
  killerTarget: number;
  detectiveScore: number;
  detectiveTarget: number;
  onOpenPause: () => void;
}

export const TvBoardHeader: React.FC<TvBoardHeaderProps> = ({
  mode,
  isSecretService,
  spies,
  killerRoleName,
  detectiveRoleName,
  killerScore,
  killerTarget,
  detectiveScore,
  detectiveTarget,
  onOpenPause,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
  <div className="neo-panel flex flex-col items-stretch justify-between gap-2 px-2 py-2 sm:flex-row sm:items-center sm:gap-4 sm:px-neo-panel rounded-neo-panel border-t-2 border-t-rose-500/50 shrink-0 z-10">
    {/* Статусы и счета участников */}
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:justify-start sm:gap-5 lg:gap-7 min-w-0">
      {isSecretService && spies.length > 0 ? (
        spies.map((spy, idx) => {
          const color = SPY_COLORS[idx % SPY_COLORS.length];
          return (
            <div key={spy.id || idx} className="flex min-w-0 max-w-full items-center gap-1 sm:gap-2.5">
              <span aria-hidden="true" className={`size-2 sm:size-3 shrink-0 rounded-full ${color.bg} border ${color.border} shadow-[0_0_8px_rgba(255,255,255,0.4)]`} />
              <span className="min-w-0 overflow-hidden text-xs sm:text-lg font-bold tracking-wide text-zinc-200 font-display whitespace-normal break-words [overflow-wrap:anywhere] leading-tight">
                {spy.name}: <span className={`${color.text} font-mono font-black tabular-nums text-xs sm:text-2xl`}>{spy.trophies}/{killerTarget}</span>
              </span>
            </div>
          );
        })
      ) : (
        <>
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-3 w-3 rounded-full bg-accent-danger shadow-[0_0_10px_rgba(225,29,72,0.8)] shrink-0" />
            <div className="leading-tight">
              <span className="text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-300 block font-bold">{killerRoleName}</span>
              <span className="text-lg sm:text-2xl font-mono font-black tabular-nums text-rose-400">
                {killerScore} <span className="text-xs sm:text-sm text-zinc-200 font-display font-bold uppercase tracking-wider">/ {killerTarget} {mode === GAME_MODES.THIEF_HUNT ? g.stolen : mode === GAME_MODES.LINE_UP ? g.penaltiesCaps : g.victimsCaps}</span>
              </span>
            </div>
          </div>
          <div aria-hidden="true" className="h-7 w-px bg-white/15 shrink-0" />
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-3 w-3 rounded-full bg-accent-primary shadow-[0_0_10px_rgba(37,99,235,0.8)] shrink-0" />
            <div className="leading-tight">
              <span className="text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-300 block font-bold">{detectiveRoleName}</span>
              {mode === GAME_MODES.LINE_UP && (
                <span className="text-lg sm:text-2xl font-mono font-black tabular-nums text-blue-400">
                  {detectiveScore} <span className="text-xs sm:text-sm text-zinc-200 font-display font-bold uppercase tracking-wider">/ {detectiveTarget} {g.penaltiesCaps}</span>
                </span>
              )}
            </div>
          </div>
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
        className="neo-btn neo-btn-secondary min-w-0 min-h-[44px] px-2 sm:px-4 py-2 text-xs sm:text-sm font-display font-bold uppercase tracking-wide sm:tracking-wider gap-1 sm:gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/90 focus:scale-105 focus:border-white focus:shadow-[0_0_20px_rgba(255,255,255,0.35)]"
      >
        <Icons.Settings />
        <span>{g.pauseMenuEsc}</span>
      </Button>
    </div>
  </div>
);
};
