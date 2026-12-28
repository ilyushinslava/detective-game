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

  const roleBadgeClass = isKillerSide
    ? 'text-rose-200 bg-rose-950/75 border border-rose-500/45'
    : 'text-blue-200 bg-blue-950/75 border border-blue-500/45';

  const winnerCardClass = isCharWinner
    ? isKillerSide
      ? 'border border-rose-500/80 border-t-2 border-t-rose-400 shadow-[0_10px_28px_rgba(0,0,0,0.8),0_0_22px_rgba(225,29,72,0.3)] ring-1 ring-rose-400/40 bg-background-main'
      : 'border border-blue-500/80 border-t-2 border-t-blue-400 shadow-[0_10px_28px_rgba(0,0,0,0.8),0_0_22px_rgba(37,99,235,0.3)] ring-1 ring-blue-400/40 bg-background-main'
    : 'border border-white/10 bg-background-main/75';

  const winnerPillClass = isKillerSide
    ? 'bg-rose-600 text-white shadow-[0_0_12px_rgba(225,29,72,0.45)]'
    : 'bg-blue-600 text-white shadow-[0_0_12px_rgba(37,99,235,0.45)]';

  const isClickable = Boolean(char && imgUrl);

  return (
    <div
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      aria-label={isClickable ? `${roleName || ''} ${char!.name}`.trim() : undefined}
      onClick={() => {
        if (isClickable && char) {
          onSelectPhoto(char);
        }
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
      className={`game-over-participant group relative min-h-44 sm:min-h-48 min-w-0 overflow-hidden rounded-2xl flex flex-col justify-between p-3 select-none transition-[transform,border-color,box-shadow] duration-200 ${winnerCardClass} ${
        isClickable ? 'cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80' : ''
      }`}
    >
      {imgUrl ? (
        <>
          <img
            src={imgUrl}
            alt={char?.name || roleName}
            decoding="async"
            className={`absolute inset-0 w-full h-full object-cover contrast-125 transition-transform duration-300 group-hover:scale-105 ${
              isCharWinner ? 'grayscale opacity-100' : 'grayscale opacity-60'
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/50 to-zinc-950/70" />
        </>
      ) : (
        <div className="absolute inset-0 bg-zinc-900/60 flex items-center justify-center" aria-hidden="true">
          <span className="font-mono font-bold text-2xl text-zinc-700">{charNumber}</span>
        </div>
      )}

      <div className="relative z-30 flex items-center justify-between gap-1.5 min-w-0 w-full">
        {isCharWinner ? (
          <span className={`font-display font-black text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-neo-badge whitespace-normal break-words min-w-0 ${winnerPillClass}`}>
            {winnerLabel}
          </span>
        ) : (
          <span className="bg-background-main/90 text-zinc-300 border border-white/10 font-display font-bold text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-neo-badge whitespace-normal break-words min-w-0">
            {defeatLabel}
          </span>
        )}
        <span className="font-mono font-bold text-[11px] text-zinc-200 drop-shadow-sm shrink-0">
          {charNumber}
        </span>
      </div>

      {!isCharWinner && char && (() => {
        const defeatLabelText = localizeEvent(getDefeatLabel(char), g);
        if (char.isArrested) {
          return (
            <div className="neo-arrest-gate neo-arrest-gate--animate" aria-hidden="true">
              <div className="neo-arrest-bars" />
              <div className="neo-arrest-flash" />
              <div
                data-testid="gameover-stamp-band"
                className="neo-arrest-stamp neo-stamp-band--arrested"
              >
                <span className="neo-stamp-band-text">{defeatLabelText}</span>
              </div>
            </div>
          );
        }
        const statusBandClass =
          char.unmaskedSpyIndex !== undefined
            ? 'neo-stamp-band--exposed'
            : char.isAlive === false
              ? 'neo-stamp-band--dead'
              : char.isExonerated
                ? 'neo-stamp-band--alibi'
                : 'neo-stamp-band--neutral';
        return (
          <div className="neo-stamp-band-zone neo-stamp-band-zone--victory" aria-hidden="true">
            <div
              data-testid="gameover-stamp-band"
              className={`neo-stamp-band ${statusBandClass}`}
            >
              <span className="neo-stamp-band-text">{defeatLabelText}</span>
            </div>
          </div>
        );
      })()}

      <div className="game-over-participant-name relative z-30 mt-auto pr-6 min-w-0 w-full">
        <span
          title={roleName}
          className={`inline-block max-w-full whitespace-normal break-words leading-tight text-[11px] font-black tracking-widest uppercase px-2 py-0.5 rounded-md mb-1.5 drop-shadow-sm ${roleBadgeClass}`}
        >
          {roleName}
        </span>
        <span
          title={char ? char.name : unrevealedLabel}
          className="text-xs sm:text-sm font-bold uppercase leading-tight drop-shadow-md text-white block whitespace-normal break-words"
        >
          {char ? char.name : unrevealedLabel}
        </span>
      </div>

      {char && imgUrl && (
        <div className="game-over-photo-hint absolute bottom-2.5 right-2.5 z-10 w-5 h-5 rounded-md bg-background-main/85 border border-white/10 flex items-center justify-center text-zinc-400 group-hover:text-white transition-colors">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3 h-3">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </div>
      )}
    </div>
  );
};
