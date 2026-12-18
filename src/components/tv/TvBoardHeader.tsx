import React from 'react';
import { SPY_COLORS, type GameModeType, type SpyPlayer } from '../../types/game';
import { Button } from '../ui/Button';
import { TvBoardIcons as Icons } from './TvBoardIcons';
import type { TvCityTensionLevel } from './useTvBoardDerivedState';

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
  activeTension: {
    id: TvCityTensionLevel;
    label: string;
    percent: number;
    labelClass: string;
    barClass: string;
    dotClass: string;
  };
  onCycleTension: () => void;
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
  activeTension,
  onCycleTension,
  onOpenPause,
}) => (
  <div className="neo-panel flex flex-col items-stretch justify-between gap-2 px-2 py-2 sm:flex-row sm:items-center sm:gap-4 sm:px-neo-panel rounded-neo-panel border-t-2 border-t-rose-500/50 shrink-0 z-10">
    {/* Статусы и счета участников */}
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:justify-start sm:gap-5 lg:gap-7 min-w-0">
      {isSecretService && spies.length > 0 ? (
        spies.map((spy, idx) => {
          const color = SPY_COLORS[idx % SPY_COLORS.length];
          return (
            <div key={spy.id || idx} className="flex min-w-0 max-w-full items-center gap-1 sm:gap-2.5">
              <span className={`size-2 sm:size-3 shrink-0 rounded-full ${color.bg} border ${color.border} shadow-[0_0_8px_rgba(255,255,255,0.4)]`} />
              <span className="min-w-0 overflow-hidden text-xs sm:text-lg font-bold tracking-wide text-zinc-200 font-display whitespace-normal break-words [overflow-wrap:anywhere] leading-tight">
                {spy.name}: <span className={`${color.text} font-mono font-black text-xs sm:text-2xl`}>{spy.trophies}/{killerTarget}</span>
              </span>
            </div>
          );
        })
      ) : (
        <>
          <div className="flex items-center gap-3">
            <span className="h-3 w-3 rounded-full bg-accent-danger shadow-[0_0_10px_rgba(225,29,72,0.8)] shrink-0" />
            <div className="leading-tight">
              <span className="text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-300 block font-bold">{killerRoleName}</span>
              <span className="text-lg sm:text-2xl font-mono font-black tabular-nums text-rose-400">
                {killerScore} <span className="text-xs sm:text-sm text-zinc-200 font-display font-bold uppercase tracking-wider">/ {killerTarget} {mode === 'THIEF_HUNT' ? 'УКРАДЕНО' : mode === 'LINE_UP' ? 'ШТРАФОВ' : 'ЖЕРТВ'}</span>
              </span>
            </div>
          </div>
          <div className="h-7 w-px bg-white/15 shrink-0" />
          <div className="flex items-center gap-3">
            <span className="h-3 w-3 rounded-full bg-accent-primary shadow-[0_0_10px_rgba(37,99,235,0.8)] shrink-0" />
            <div className="leading-tight">
              <span className="text-xs sm:text-sm font-display uppercase tracking-wider text-zinc-300 block font-bold">{detectiveRoleName}</span>
              {mode === 'LINE_UP' && (
                <span className="text-lg sm:text-2xl font-mono font-black tabular-nums text-blue-400">
                  {detectiveScore} <span className="text-xs sm:text-sm text-zinc-200 font-display font-bold uppercase tracking-wider">/ {detectiveTarget} ШТРАФОВ</span>
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </div>

    {/* Правый блок статус-бара: Индикатор «Накал в городе» + Кнопка меню паузы */}
    <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:gap-3 shrink-0">
      <button
        type="button"
        tabIndex={-1}
        data-testid="tv-city-tension"
        onClick={onCycleTension}
        title="Нажмите, чтобы переключить уровень накала в городе"
        className="neo-panel neo-btn min-h-11 rounded-neo-control px-2 sm:px-3 py-1.5 flex items-center gap-3 text-left border border-white/15 hover:border-white/30"
      >
        <div>
          <div className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-zinc-300 leading-none">
            <span aria-hidden="true" className={`w-2 h-2 rounded-full ${activeTension.dotClass}`} />
            <span>НАКАЛ В ГОРОДЕ</span>
          </div>
          <div
            data-testid="tv-city-tension-label"
            className={`font-display text-sm sm:text-base font-bold uppercase tracking-wider leading-tight mt-0.5 ${activeTension.labelClass}`}
          >
            {activeTension.label}
          </div>
        </div>
        <div className="hidden sm:block w-24 h-2.5 rounded-full bg-background-main border border-white/10 overflow-hidden p-0.5 shrink-0">
          <div
            className={`h-full rounded-full transition-[width,background-color] duration-500 ${activeTension.barClass}`}
            style={{ width: `${activeTension.percent}%` }}
          />
        </div>
      </button>

      <Button
        variant="secondary"
        data-tv-pause-btn="true"
        tabIndex={0}
        onClick={onOpenPause}
        className="neo-btn neo-btn-secondary min-w-0 px-2 sm:px-4 py-2 text-xs sm:text-sm font-display font-bold uppercase tracking-wide sm:tracking-wider gap-1 sm:gap-2 focus:outline-none focus:scale-105 focus:border-white focus:shadow-[0_0_20px_rgba(255,255,255,0.35)]"
      >
        <Icons.Settings />
        <span>МЕНЮ ПАУЗЫ [ESC]</span>
      </Button>
    </div>
  </div>
);
