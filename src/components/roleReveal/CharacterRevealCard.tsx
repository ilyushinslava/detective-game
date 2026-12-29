import { useTranslation } from "../../i18n/context";
import React from "react";
import type { Character } from "../../types/game";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import { CARD_NAME_PLATE_BG_CLASS } from "../character/cardVisuals";
import { renderSilhouetteSvg } from "./RoleRevealIcons";

export interface CharacterRevealCardProps {
  character: Character | undefined;
  titleLabel?: string;
  isRed: boolean;
  onOpenFullscreen: (preview: { url: string; name: string; id: string }) => void;
}

export const CharacterRevealCard: React.FC<CharacterRevealCardProps> = ({
  character,
  isRed,
  onOpenFullscreen,
}) => {
  const {
    t: { gameplay: g },
  } = useTranslation();

  const imageAsset = character?.id
    ? getCharacterPortraitPath(character.id)
    : null;

  const canOpenPreview = Boolean(imageAsset && character);

  const handleOpenPreview = () => {
    if (imageAsset && character) {
      onOpenFullscreen({
        url: imageAsset,
        name: character.name,
        id: character.id,
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!canOpenPreview) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleOpenPreview();
    }
  };

  const numberLabel = character?.id
    ? `#${character.id.replace("c", "").padStart(2, "0")}`
    : "";

  return (
    <div className="flex flex-col w-[184px] sm:w-[216px] md:w-full md:h-full shrink-0 md:shrink md:min-h-0">
      <div
        role={canOpenPreview ? "button" : undefined}
        tabIndex={canOpenPreview ? 0 : undefined}
        aria-label={
          canOpenPreview && character
            ? g.portraitTitle(character.name)
            : undefined
        }
        onClick={handleOpenPreview}
        onKeyDown={handleKeyDown}
        className={`relative flex flex-col w-full h-[252px] sm:h-[286px] md:h-full md:min-h-0 rounded-xl overflow-hidden border border-white/15 bg-background-card shadow-[0_18px_38px_rgba(0,0,0,0.65)] select-none ${
          canOpenPreview
            ? `cursor-zoom-in touch-manipulation group focus-visible:outline-none focus-visible:ring-2 ${
                isRed
                  ? "focus-visible:ring-rose-400/90"
                  : "focus-visible:ring-blue-400/90"
              } focus-visible:ring-offset-2 focus-visible:ring-offset-background-main`
            : ""
        }`}
      >
        {/* Портрет: object-cover object-top, без чёрной заливки поверх лица */}
        <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-background-card">
          {imageAsset ? (
            <img
              src={imageAsset}
              alt={character?.name || g.identity}
              className="w-full h-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center p-6">
              {renderSilhouetteSvg(character?.id || "c0")}
            </div>
          )}

          {/* Компактная иконка лупы в углу */}
          {canOpenPreview && (
            <span
              aria-hidden="true"
              className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-background-main/75 border border-white/20 text-white flex items-center justify-center transition-transform duration-150 group-hover:scale-105 group-hover:bg-background-main/90 group-hover:border-white/40 motion-reduce:transition-none"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4 h-4"
              >
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
                <line x1="11" y1="8" x2="11" y2="14" />
                <line x1="8" y1="11" x2="14" y2="11" />
              </svg>
            </span>
          )}
        </div>

        {/* Плашка имени и номера под фото (SSOT --neo-card-name-plate-bg) */}
        <div
          className={`shrink-0 ${CARD_NAME_PLATE_BG_CLASS} border-t border-white/10 px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-baseline justify-between gap-2 text-left`}
        >
          <span className="font-display font-bold text-base sm:text-lg md:text-xl text-white uppercase tracking-wide leading-tight break-words">
            {character?.name ?? g.unknownLabel}
          </span>
          {numberLabel && (
            <span className="font-mono text-xs font-semibold text-zinc-300 shrink-0">
              {numberLabel}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
