import React from 'react';
import { Button } from '../ui/Button';

export interface GameOverActionsProps {
  isMultiplayer: boolean;
  onRestart?: () => void;
  onExitToMenu?: () => void;
  onRematchSwap?: () => void;
  onRematchRandom?: () => void;
  onRematchSame?: () => void;
  translations: {
    rematchSwap: string;
    rematchRandom: string;
    rematchSame: string;
    restart: string;
    exitToMenu: string;
  };
}

export const GameOverActions: React.FC<GameOverActionsProps> = ({
  isMultiplayer,
  onRestart,
  onExitToMenu,
  onRematchSwap,
  onRematchRandom,
  onRematchSame,
  translations: go,
}) => {
  return (
    <>
      {isMultiplayer ? (
        <div className="game-over-rematches flex flex-col gap-2 w-full">
          <Button
            variant="primary"
            fullWidth
            tabIndex={0}
            data-dpad-primary="true"
            onClick={onRematchSwap}
            className="min-h-[48px] font-display text-sm font-black uppercase tracking-wider gap-2 shadow-[0_8px_24px_rgba(37,99,235,0.3)]"
          >
            <span>⇄</span> {go.rematchSwap}
          </Button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
            <Button
              variant="secondary"
              fullWidth
              tabIndex={0}
              onClick={onRematchRandom}
              className="min-h-[44px] text-xs font-display font-bold uppercase tracking-wider gap-1.5 whitespace-normal leading-tight"
            >
              <span className="font-mono font-bold text-[11px] text-blue-300">[RND]</span> {go.rematchRandom}
            </Button>

            <Button
              variant="secondary"
              fullWidth
              tabIndex={0}
              onClick={onRematchSame}
              className="min-h-[44px] text-xs font-display font-bold uppercase tracking-wider gap-1.5 whitespace-normal leading-tight"
            >
              <span>↻</span> {go.rematchSame}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="primary-danger"
          fullWidth
          tabIndex={0}
          data-dpad-primary="true"
          onClick={onRestart}
          className="rounded-xl !h-12 font-display text-sm font-black uppercase tracking-wider gap-2 shadow-[0_10px_28px_rgba(225,29,72,0.35)] transition-[transform,background-color,border-color,box-shadow] focus:outline-none focus:scale-105 focus:border-white focus:bg-white/20 focus:shadow-[0_0_25px_rgba(255,255,255,0.45)] cursor-pointer"
        >
          <span>{go.restart}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </Button>
      )}

      <Button
        variant="ghost"
        fullWidth
        tabIndex={0}
        onClick={onExitToMenu}
        className="game-over-exit min-h-[44px] text-zinc-400 hover:text-zinc-100 text-xs sm:text-sm font-bold uppercase tracking-wider py-3 mt-2.5 transition-[transform,background-color,border-color,color,box-shadow] rounded-xl focus:outline-none focus:scale-105 focus:border-white focus:bg-white/20 focus:text-white focus:shadow-[0_0_20px_rgba(255,255,255,0.35)] cursor-pointer"
      >
        <span>{go.exitToMenu}</span>
      </Button>
    </>
  );
};
