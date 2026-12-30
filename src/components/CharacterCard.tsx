import { useTranslation } from "../i18n/context";
import { memo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { type Character, type GameModeType } from "../types/game";
import { characterHasCoin, isSecretServiceMode, isThiefHuntMode } from "../constants/gameMeta";
import {
  renderSilhouette,
  CharacterStamps,
  CoinIndicator,
  CARD_NAME_PLATE_BG_CLASS,
  resolveCardVisualState,
  getCardFrameClasses,
  getNeighborDashedBorderClass,
  getMyCharacterRingClass,
  getMyCharacterViewfinderBorderClass,
  getMyCharacterViewfinderColorVar,
  getSelectionHighlightClass,
  getCardNumberClass,
  getCardNameTextClass,
  type StampSize,
} from "./character";
import { characterImages } from "../constants/characterImages";

export { renderSilhouette };

export interface CharacterCardProps {
  mode: GameModeType;
  character: Character;
  isSelected: boolean;
  neighborRole?: "red" | "blue" | "purple" | null;
  neighborHighlightColor?: string | null;
  isUniformedOfficer?: boolean;
  patrolTransition?: "entered" | "departed" | null;
  isHandPreview?: boolean;
  isTargetVictim?: boolean;
  radarRingColor?: string | null;
  isRadarCenter?: boolean;
  isError?: boolean;
  isMyCharacter?: boolean;
  isOverlapZone?: boolean;
  isPVP?: boolean;
  myRoleColor?: "red" | "blue";
  isLastRobbed?: boolean;
  stampSize?: StampSize;
  hideNameOnMobile?: boolean;
  onClick: () => void;
}

export const areCharacterCardPropsEqual = (
  prev: CharacterCardProps,
  next: CharacterCardProps
): boolean => {
  if (prev.mode !== next.mode) return false;
  if (prev.isSelected !== next.isSelected) return false;
  if (prev.neighborRole !== next.neighborRole) return false;
  if (prev.neighborHighlightColor !== next.neighborHighlightColor) return false;
  if (prev.isUniformedOfficer !== next.isUniformedOfficer) return false;
  if (prev.patrolTransition !== next.patrolTransition) return false;
  if (prev.isHandPreview !== next.isHandPreview) return false;
  if (prev.isTargetVictim !== next.isTargetVictim) return false;
  if (prev.radarRingColor !== next.radarRingColor) return false;
  if (prev.isRadarCenter !== next.isRadarCenter) return false;
  if (prev.isError !== next.isError) return false;
  if (prev.isMyCharacter !== next.isMyCharacter) return false;
  if (prev.isOverlapZone !== next.isOverlapZone) return false;
  if (prev.isPVP !== next.isPVP) return false;
  if (prev.myRoleColor !== next.myRoleColor) return false;
  if (prev.isLastRobbed !== next.isLastRobbed) return false;
  if (prev.stampSize !== next.stampSize) return false;
  if (prev.hideNameOnMobile !== next.hideNameOnMobile) return false;

  const prevChar = prev.character;
  const nextChar = next.character;

  if (prevChar.id !== nextChar.id) return false;
  if (prevChar.name !== nextChar.name) return false;
  if (prevChar.isAlive !== nextChar.isAlive) return false;
  if (prevChar.isExonerated !== nextChar.isExonerated) return false;
  if (prevChar.isRobbed !== nextChar.isRobbed) return false;
  if (characterHasCoin(prevChar, prev.mode) !== characterHasCoin(nextChar, next.mode)) return false;
  if (prevChar.unmaskedSpyIndex !== nextChar.unmaskedSpyIndex) return false;
  if (prevChar.isArrested !== nextChar.isArrested) return false;
  if ((prevChar as any).role !== (nextChar as any).role) return false;

  return true;
};

const CharacterCardComponent = ({
  mode,
  character,
  isSelected,
  neighborRole,
  neighborHighlightColor: neighborColor,
  isUniformedOfficer,
  patrolTransition = null,
  isHandPreview = false,
  isTargetVictim: targetVictim,
  onClick,
  isRadarCenter,
  isError = false,
  isMyCharacter = false,
  isPVP = false,
  myRoleColor,
  stampSize = "compact",
  hideNameOnMobile = false,
}: CharacterCardProps) => {
  const { t: { gameplay: g } } = useTranslation();
  const [imgError, setImgError] = useState(false);
  const visual = resolveCardVisualState(character, mode, { isTargetVictim: targetVictim });
  const { active, isDead, isArrested, isExonerated, isTargetVictim, hasCoin } = visual;
  const isSecretService = isSecretServiceMode(mode);
  const neighborHighlightColor = active && neighborColor;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={character.name}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      animate={isError ? { x: [-8, 8, -5, 5, 0] } : {}}
      transition={{ duration: 0.4 }}
      className={`relative w-full aspect-square rounded-neo-card-compact sm:rounded-neo-control p-0.5 sm:p-1.5 flex flex-col justify-between border select-none transition-[transform,border-color,box-shadow] duration-100 motion-reduce:transition-none ${active ? `active:scale-[0.98] motion-reduce:active:scale-100 cursor-pointer ${!isSelected ? "[@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.015]" : ""}` : "cursor-default"} touch-manipulation overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-blue-400/90 focus-visible:ring-offset-1 focus-visible:ring-offset-background-main ${getCardFrameClasses(visual, { isError, interactive: true })} ${neighborHighlightColor ? `${neighborHighlightColor} z-10` : ""} ${
        isMyCharacter && active ? getMyCharacterRingClass(myRoleColor) : ""
      } ${getSelectionHighlightClass({
        active,
        isSelected,
        isHandPreview,
        hasNeighborHighlight: Boolean(neighborHighlightColor),
      })}`}
    >
      {/* Тонкий стеклянный блик на верхней кромке карточки (Glassmorphism Neo-Noir) */}
      <div className="absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-white/[0.1] to-transparent pointer-events-none rounded-t-neo-card-compact sm:rounded-t-neo-control z-base" />

      {/* Подсветка зоны 3x3: соседи персонажа (ровный пунктир без изменения толщины рамки и эффекта вдавливания) */}
      {active && neighborRole && !isMyCharacter && (
        <div
          data-testid="neighbor-highlight"
          className={`absolute inset-0 rounded-neo-card-compact sm:rounded-neo-control pointer-events-none z-10 border border-dashed ${getNeighborDashedBorderClass(neighborRole, myRoleColor)}`}
        />
      )}

      {/* Подсветка центра зоны 3x3: тактическая рамка-видоискатель секретного персонажа игрока */}
      {isMyCharacter && active && (
        <div
          data-testid="my-character-highlight"
          style={{ "--neo-vf-color": getMyCharacterViewfinderColorVar(myRoleColor) } as React.CSSProperties}
          className={`absolute inset-0 rounded-neo-card-compact sm:rounded-neo-control pointer-events-none z-20 border ${getMyCharacterViewfinderBorderClass(myRoleColor)}`}
        >
          <span className="neo-vf-corner neo-vf-tl" />
          <span className="neo-vf-corner neo-vf-tr" />
          <span className="neo-vf-corner neo-vf-bl" />
          <span className="neo-vf-corner neo-vf-br" />
        </div>
      )}

      {(() => {
        const imageAsset = characterImages[`../assets/characters/${character.id}.webp`]?.default;
        return (
          <div
            data-testid="character-portrait"
            className={`absolute inset-0 flex items-center justify-center pointer-events-none z-0 transition-[filter,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              isDead ? "grayscale contrast-110 brightness-50" : ""
            }`}
          >
            {imageAsset && !imgError ? (
              <img
                src={imageAsset}
                alt={character.name}
                draggable={false}
                className={`w-full h-full object-cover object-top rounded-neo-card-compact pointer-events-none select-none transition-[filter,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                  isDead
                    ? "opacity-80 grayscale contrast-110 brightness-50"
                    : "opacity-75 grayscale contrast-125"
                }`}
                onError={() => setImgError(true)}
                decoding="async"
              />
            ) : (
              <div className={`w-full h-full flex items-center justify-center ${isDead ? "opacity-35" : "opacity-40"}`}>
                {renderSilhouette(character.id)}
              </div>
            )}
          </div>
        );
      })()}

      <div className="flex items-start justify-between gap-0.5 z-[35] w-full leading-none px-0.5 pt-0.5">
        <div className="flex items-center gap-1 shrink-0 min-w-0">
          <span
            className={`character-number text-[11px] md:text-xs font-mono font-bold drop-shadow shrink-0 ${
              isMyCharacter && active ? "hidden lg:inline" : "inline"
            } ${getCardNumberClass(visual)}`}
          >
            {`#${character.id.replace("c", "").padStart(2, "0")}`}
          </span>
          {isMyCharacter && active && (() => {
            const isRed = myRoleColor
              ? myRoleColor === "red"
              : mode === "MANIAC_VS_OPERATIVE" || mode === "THIEF_HUNT";
            return (
              <span
                data-testid="my-character-badge"
                className={`character-self font-mono text-[11px] font-bold uppercase px-1 md:px-1.5 py-[1px] rounded-md tracking-wider shadow-sm shrink-0 border border-white/35 text-white ${
                  isRed ? "bg-rose-600" : "bg-blue-600"
                }`}
              >
                {g.you}
              </span>
            );
          })()}
        </div>

        {(hasCoin && !isDead) || (isTargetVictim && !isDead) || (isUniformedOfficer && active) || (isRadarCenter && active) ? (
          <div className="flex items-center gap-0.5 leading-none shrink-0 bg-black/60 rounded-full px-1 py-0.5 border border-white/10">
            {hasCoin && !isDead && <CoinIndicator />}
            {isTargetVictim && !isDead && (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="w-2.5 h-2.5 md:w-3 md:h-3 text-rose-500 drop-shadow-[0_0_5px_rgba(225,29,72,0.8)]"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="22" y1="12" x2="18" y2="12" />
                <line x1="6" y1="12" x2="2" y2="12" />
                <line x1="12" y1="6" x2="12" y2="2" />
                <line x1="12" y1="22" x2="12" y2="18" />
              </svg>
            )}
            {isUniformedOfficer && active && (
              <motion.span
                key={`patrol-badge-${character.id}`}
                data-testid="patrol-officer-badge"
                initial={patrolTransition === "entered" ? { scale: 1.75, opacity: 0 } : false}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 420, damping: 22 }}
                className="inline-flex items-center justify-center"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-2.5 h-2.5 md:w-3 md:h-3 text-blue-400">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="M8 11l4 3 4-3" />
                </svg>
              </motion.span>
            )}
            {isRadarCenter && active && (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="w-2.5 h-2.5 md:w-3 md:h-3 text-blue-400 drop-shadow-[0_0_5px_rgba(37,99,235,0.8)]"
              >
                <path d="M12 20v-8" />
                <path d="M8 12a4 4 0 0 1 8 0" />
                <path d="M4 12a8 8 0 0 1 16 0" />
              </svg>
            )}
          </div>
        ) : null}
      </div>

      <CharacterStamps
        isDead={isDead}
        isExonerated={isExonerated}
        isArrested={isArrested}
        characterId={character.id}
        unmaskedSpyIndex={character.unmaskedSpyIndex}
        isSecretService={isSecretService}
        size={stampSize}
        zoneClassName={hideNameOnMobile ? "bottom-1 sm:bottom-[28px]" : undefined}
      />

      <AnimatePresence>
        {isThiefHuntMode(mode) && hasCoin && (
          <motion.div
            key="active-coin-edge"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{
              scale: [1, 1.3, 0],
              opacity: [1, 0.8, 0],
              transition: { duration: 0.25, ease: "easeOut" },
            }}
            className="absolute bottom-0 inset-x-0 h-[2px] z-20 pointer-events-none bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_8px_rgba(245,158,11,0.7)]"
          />
        )}
      </AnimatePresence>

      {active && character.isRobbed && (
        <div
          title={g.robbed}
          className="absolute bottom-0 inset-x-0 h-[2px] z-20 pointer-events-none bg-gradient-to-r from-transparent via-zinc-600/40 to-transparent"
        />
      )}

      <AnimatePresence>
        {patrolTransition === "entered" && active && (
          <motion.div
            key={`patrol-enter-${character.id}`}
            data-testid="patrol-enter-pulse"
            initial={{ opacity: 0.95, scale: 1.12 }}
            animate={{ opacity: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.75, ease: "easeOut" }}
            className="absolute inset-0 rounded-neo-card-compact sm:rounded-neo-control pointer-events-none z-30 border-2 border-blue-400 bg-blue-500/25 shadow-[0_0_20px_rgba(59,130,246,0.75)]"
          />
        )}
        {patrolTransition === "departed" && active && (
          <motion.div
            key={`patrol-depart-${character.id}`}
            data-testid="patrol-depart-fade"
            initial={{ opacity: 0.85, scale: 1 }}
            animate={{ opacity: 0, scale: 0.85 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65, ease: "easeOut" }}
            className="absolute inset-0 rounded-neo-card-compact sm:rounded-neo-control pointer-events-none z-20 border border-blue-400/70 bg-blue-950/30 flex items-center justify-center"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6 text-blue-300/80">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M8 11l4 3 4-3" />
            </svg>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className={`character-name-plate absolute bottom-0 inset-x-0 z-30 ${
          hideNameOnMobile ? "hidden sm:flex" : "flex"
        } flex-col items-center justify-end pointer-events-none transform-none`}
      >
        <span
          title={character.name}
          className={`character-name w-full text-center flex flex-col items-center text-[11px] xl:text-xs 2xl:text-sm font-bold leading-[1.02] md:leading-[1.08] tracking-tighter uppercase px-0.5 sm:px-1 py-[1px] rounded-b-neo-card-compact ${CARD_NAME_PLATE_BG_CLASS} transform-none break-normal whitespace-pre-line hyphens-none select-none ${getCardNameTextClass(visual)}`}
        >
          {character.name.includes(" ") ? character.name.replace(" ", "\n") : character.name}
        </span>
      </div>
    </motion.div>
  );
};

export const CharacterCard = memo(CharacterCardComponent, areCharacterCardPropsEqual);
