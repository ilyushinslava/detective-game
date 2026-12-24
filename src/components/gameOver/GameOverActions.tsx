import React from 'react';
import { Button } from '../ui/Button';
import { Icons } from '../ui/Icons';

export interface GameOverActionsProps {
  isMultiplayer: boolean;
  onRestart?: () => void;
  onExitToMenu?: () => void;
  onRematchSwap?: () => void;
  onRematchRandom?: () => void;
  onRematchSame?: () => void;
  onShareCase?: () => void;
  shareStatus?: 'idle' | 'copied' | 'shared' | 'downloaded';
  translations: {
    rematchSwap: string;
    rematchRandom: string;
    rematchSame: string;
    restart: string;
    exitToMenu: string;
    shareCase: string;
    shareCopied: string;
    shareShared: string;
    shareCardSaved?: string;
  };
}

export const GameOverActions: React.FC<GameOverActionsProps> = ({
  isMultiplayer,
  onRestart,
  onExitToMenu,
  onRematchSwap,
  onRematchRandom,
  onRematchSame,
  onShareCase,
  shareStatus = 'idle',
  translations: go,
}) => {
  const shareLabel =
    shareStatus === 'shared'
      ? go.shareShared
      : shareStatus === 'downloaded'
        ? (go.shareCardSaved || go.shareCopied)
        : shareStatus === 'copied'
          ? go.shareCopied
          : go.shareCase;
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
            <span aria-hidden="true">⇄</span> {go.rematchSwap}
          </Button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
            <Button
              variant="secondary"
              fullWidth
              tabIndex={0}
              onClick={onRematchRandom}
              className="min-h-[44px] text-xs font-display font-bold uppercase tracking-wider gap-1.5 whitespace-normal leading-tight"
            >
              <span aria-hidden="true" className="font-mono font-bold text-[11px] text-blue-300">[RND]</span> {go.rematchRandom}
            </Button>

            <Button
              variant="secondary"
              fullWidth
              tabIndex={0}
              onClick={onRematchSame}
              className="min-h-[44px] text-xs font-display font-bold uppercase tracking-wider gap-1.5 whitespace-normal leading-tight"
            >
              <span aria-hidden="true">↻</span> {go.rematchSame}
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
          className="rounded-xl !h-12 font-display text-sm font-black uppercase tracking-wider gap-2 shadow-[0_10px_28px_rgba(225,29,72,0.35)] transition-[transform,background-color,border-color,box-shadow] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-2 focus-visible:ring-offset-background-panel cursor-pointer"
        >
          <span>{go.restart}</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </Button>
      )}

      {onShareCase && (
        <Button
          variant="secondary"
          fullWidth
          tabIndex={0}
          data-testid="share-case-button"
          onClick={onShareCase}
          className="min-h-[44px] mt-2.5 text-xs font-display font-bold uppercase tracking-wider gap-2 whitespace-normal leading-tight"
        >
          {shareStatus === 'idle' ? (
            <Icons.Share aria-hidden="true" className="w-4 h-4 shrink-0" />
          ) : (
            <Icons.Check aria-hidden="true" className="w-4 h-4 shrink-0 text-blue-300" />
          )}
          <span>{shareLabel}</span>
        </Button>
      )}

      <Button
        variant="ghost"
        fullWidth
        tabIndex={0}
        onClick={onExitToMenu}
        className="game-over-exit min-h-[44px] text-zinc-400 hover:text-zinc-100 text-xs sm:text-sm font-bold uppercase tracking-wider py-3 mt-2.5 transition-[transform,background-color,border-color,color,box-shadow] rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-background-panel focus-visible:text-white cursor-pointer"
      >
        <span>{go.exitToMenu}</span>
      </Button>
    </>
  );
};
