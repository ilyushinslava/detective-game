import { useTranslation } from "../../i18n/context";
import React from "react";
import type { Character } from "../../types/game";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import { renderSilhouetteSvg } from "./RoleRevealIcons";

export interface CharacterRevealCardProps {
  character: Character | undefined;
  titleLabel: string;
  isRed: boolean;
  onOpenFullscreen: (preview: { url: string; name: string; id: string }) => void;
}

export const CharacterRevealCard: React.FC<CharacterRevealCardProps> = ({
  character,
  titleLabel,
  isRed,
  onOpenFullscreen,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const imageAsset = character?.id
    ? getCharacterPortraitPath(character.id)
    : null;
  const gradient = isRed
    ? "from-rose-950 via-zinc-950/80 to-transparent"
    : "from-blue-950 via-zinc-950/80 to-transparent";
  const border = isRed
    ? "border-rose-500/50 shadow-[0_8px_24px_rgba(0,0,0,0.6)]"
    : "border-blue-500/50 shadow-[0_8px_24px_rgba(0,0,0,0.6)]";

  const canOpenPreview = Boolean(imageAsset && character);
  const handleOpenPreview = () => {
    if (imageAsset && character) {
      onOpenFullscreen({ url: imageAsset, name: character.name, id: character.id });
    }
  };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!canOpenPreview) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleOpenPreview();
    }
  };

  return (
    <div
      role={canOpenPreview ? "button" : undefined}
      tabIndex={canOpenPreview ? 0 : undefined}
      aria-label={canOpenPreview && character ? g.portraitTitle(character.name) : undefined}
      style={{ "--neo-vf-color": isRed ? "var(--neo-viewfinder-threat)" : "var(--neo-viewfinder-law)" } as React.CSSProperties}
      className={`neo-dossier-folder neo-enter-dossier ${
        isRed ? "neo-dossier-folder--threat" : "neo-dossier-folder--law"
      } relative w-full border ${border} h-[168px] sm:h-[196px] md:h-[208px] flex-col justify-between p-3.5 sm:p-4 mb-2 select-none shrink-0 ${
        canOpenPreview
          ? `cursor-pointer touch-manipulation active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 ${
              isRed ? "focus-visible:ring-rose-400/90" : "focus-visible:ring-blue-400/90"
            } focus-visible:ring-offset-2 focus-visible:ring-offset-background-main`
          : ""
      } group`}
      onClick={handleOpenPreview}
      onKeyDown={handleKeyDown}
    >
      <span className="neo-vf-corner neo-vf-tl" />
      <span className="neo-vf-corner neo-vf-tr" />
      <span className="neo-vf-corner neo-vf-bl" />
      <span className="neo-vf-corner neo-vf-br" />

      {imageAsset ? (
        <img
          src={imageAsset}
          alt={character?.name || g.identity}
          className="absolute inset-0 w-full h-full object-cover object-top opacity-75 grayscale contrast-125 group-hover:scale-105 transition-transform duration-500"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center p-6 pt-10">
          {renderSilhouetteSvg(character?.id || "c0")}
        </div>
      )}
      <div
        className={`absolute bottom-0 left-0 right-0 h-[46%] bg-gradient-to-t ${gradient} pointer-events-none`}
      />

      <div className="relative z-10 flex items-center justify-between pointer-events-none">
        <span
          className={`text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-1 rounded border ${
            isRed
              ? "bg-rose-950/90 text-rose-200 border-rose-600/70"
              : "bg-blue-950/90 text-blue-200 border-blue-600/70"
          }`}
        >
          {titleLabel}
        </span>
        <span className="text-xs font-mono font-bold text-zinc-300">
          {character?.id ? `#${character.id.replace("c", "").padStart(2, "0")}` : ""}
        </span>
      </div>

      <div className="relative z-10 text-left pointer-events-none flex flex-col justify-end h-full">
        <div className="flex items-center gap-1.5 mb-1.5 opacity-90">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="w-3.5 h-3.5 text-zinc-300 shrink-0"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
            <line x1="11" y1="8" x2="11" y2="14" />
            <line x1="8" y1="11" x2="14" y2="11" />
          </svg>
          <span className="text-[11px] font-mono font-semibold text-zinc-300 uppercase tracking-wider">
            {g.viewPortrait}
          </span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-display font-bold text-white uppercase tracking-wider leading-none drop-shadow-md">
          {character?.name ?? g.unknownLabel}
        </h2>
      </div>
    </div>
  );
};
