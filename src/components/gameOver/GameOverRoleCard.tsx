import { getDefeatLabel } from "../../constants/gameMeta";
import { useTranslation } from "../../i18n/context";
import { localizeEvent } from "../../i18n/events";
import React from 'react';
import type { Character } from '../../types/game';

export interface GameOverRoleCardProps {
  char?: Character;
  roleName?: string;
  isKillerSide?: boolean;
  isKillerWinner: boolean;
  imgUrl?: string;
  winnerLabel: string;
  defeatLabel: string;
  unrevealedLabel: string;
  onSelectPhoto: (char: Character) => void;
}

export const GameOverRoleCard: React.FC<GameOverRoleCardProps> = ({
  char,
  roleName,
  isKillerSide,
  isKillerWinner,
  imgUrl,
  winnerLabel,
  defeatLabel,
  unrevealedLabel,
  onSelectPhoto,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const isCharWinner = isKillerSide ? isKillerWinner : !isKillerWinner;
  const charNumber = char ? `#${char.id.replace('c', '').padStart(2, '0')}` : '??';

  const isClickable = Boolean(char && imgUrl);
  const defeatLabelText = char ? localizeEvent(getDefeatLabel(char), g) : defeatLabel;

  const statusToneClass =
    char?.isArrested
      ? 'text-blue-200 bg-blue-950/50 border-blue-500/45'
      : char?.unmaskedSpyIndex !== undefined || char?.isAlive === false
        ? 'text-rose-200 bg-rose-950/50 border-rose-500/45'
        : 'text-zinc-300 bg-background-surface border-white/15';

  if (isCharWinner) {
    return (
      <div
        role={isClickable ? 'button' : undefined}
        tabIndex={isClickable ? 0 : undefined}
        aria-label={isClickable ? `${roleName || ''} ${char!.name}`.trim() : undefined}
        onClick={() => {
          if (isClickable && char) onSelectPhoto(char);
        }}
        onKeyDown={
          isClickable && char
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectPhoto(char);
                }
              }
            : undefined
        }
        className={`game-over-participant game-over-winner group relative w-full h-full min-h-[220px] md:min-h-[420px] overflow-hidden bg-background-surface flex flex-col justify-end select-none ${
          isClickable ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80' : ''
        }`}
      >
        {imgUrl ? (
          <>
            <img
              src={imgUrl}
              alt={char?.name || roleName}
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-top contrast-105 transition-transform duration-300 motion-reduce:transition-none group-hover:scale-[1.02]"
            />
            <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-background-main via-background-main/80 to-transparent pointer-events-none" />
          </>
        ) : (
          <div className="absolute inset-0 bg-background-surface flex items-center justify-center" aria-hidden="true">
            <span className="font-mono font-bold text-3xl text-zinc-700">{charNumber}</span>
          </div>
        )}

        <div className="game-over-participant-name relative z-20 p-4 sm:p-6 flex items-end justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span
                className={`font-display font-bold text-[11px] uppercase tracking-widest px-2 py-0.5 rounded-neo-badge ${
                  isKillerSide ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'
                }`}
              >
                {winnerLabel}
              </span>
              <span
                title={roleName}
                className={`font-mono text-[11px] font-bold uppercase tracking-wider whitespace-normal break-words leading-tight ${
                  isKillerSide ? 'text-rose-300' : 'text-blue-300'
                }`}
              >
                {roleName}
              </span>
            </div>
            <span
              title={char ? char.name : unrevealedLabel}
              className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wide leading-tight text-white block whitespace-normal break-words"
            >
              {char ? char.name : unrevealedLabel}
            </span>
          </div>
          <span className="font-mono font-semibold text-xs text-zinc-300 shrink-0 pb-0.5">
            {charNumber}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      aria-label={isClickable ? `${roleName || ''} ${char!.name}`.trim() : undefined}
      onClick={() => {
        if (isClickable && char) onSelectPhoto(char);
      }}
      onKeyDown={
        isClickable && char
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectPhoto(char);
              }
            }
          : undefined
      }
      className={`game-over-participant group w-full py-3 border-b border-white/[0.08] flex items-center justify-between gap-3 select-none min-w-0 ${
        isClickable ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80' : ''
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-neo-card overflow-hidden border border-white/15 bg-background-surface shrink-0">
          {imgUrl ? (
            <img
              src={imgUrl}
              alt={char?.name || roleName}
              decoding="async"
              className="w-full h-full object-cover object-top grayscale contrast-110 brightness-75 transition-transform duration-200 motion-reduce:transition-none group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center font-mono text-xs font-bold text-zinc-500">
              {charNumber}
            </div>
          )}
        </div>

        <div className="game-over-participant-name min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
            <span title={roleName} className="font-bold whitespace-normal break-words leading-tight">
              {roleName}
            </span>
            <span>{charNumber}</span>
          </div>
          <span
            title={char ? char.name : unrevealedLabel}
            className="text-sm font-bold uppercase leading-tight text-zinc-100 block whitespace-normal break-words"
          >
            {char ? char.name : unrevealedLabel}
          </span>
        </div>
      </div>

      <span
        data-testid="gameover-stamp-band"
        className={`font-display font-bold text-[11px] uppercase tracking-widest px-2.5 py-1 rounded-neo-badge border shrink-0 whitespace-normal break-words ${statusToneClass}`}
      >
        {defeatLabelText}
      </span>
    </div>
  );
};
