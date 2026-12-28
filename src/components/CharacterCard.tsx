import { useTranslation } from "../i18n/context";
import { memo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { type Character, type GameModeType } from "../types/game";
import { characterHasCoin, characterStatus, isSecretServiceMode, isThiefHuntMode } from "../constants/gameMeta";
import { renderSilhouette, CharacterStamps, CoinIndicator, type StampSize } from "./character";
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
}: CharacterCardProps) => {
  const { t: { gameplay: g } } = useTranslation();
  const [imgError, setImgError] = useState(false);
  const { active, isDead, isArrested, isExonerated } = characterStatus(character);
  const isSecretService = isSecretServiceMode(mode);
  const isTargetVictim = active && targetVictim;
  const neighborHighlightColor = active && neighborColor;
  const hasCoin = characterHasCoin(character, mode);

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
      className={`relative w-full aspect-square rounded-neo-card-compact sm:rounded-neo-control p-0.5 sm:p-1.5 flex flex-col justify-between border select-none transition-[transform,border-color,box-shadow] duration-100 motion-reduce:transition-none ${active ? `active:scale-[0.98] motion-reduce:active:scale-100 cursor-pointer ${!isSelected ? "[@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.015]" : ""}` : "cursor-default"} touch-manipulation overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-blue-400/90 focus-visible:ring-offset-1 focus-visible:ring-offset-background-main ${
        isError
          ? "bg-rose-950/40 border-rose-500 ring-2 ring-rose-500/70 shadow-[0_0_20px_rgba(244,63,94,0.6)] z-30"
          : isDead
            ? isSecretService || character.unmaskedSpyIndex !== undefined
              ? "bg-zinc-950/95 border-[#b85d4b]/75 shadow-[inset_0_0_16px_rgba(184,93,75,0.28)]"
              : isArrested
                ? "bg-slate-900/80 border-2 border-slate-400 shadow-[inset_0_1px_0_rgba(248,250,252,0.28),0_0_16px_rgba(148,163,184,0.3)] z-20"
                : "bg-zinc-950/95 border-rose-800/75 shadow-[inset_0_0_16px_rgba(190,18,60,0.32)]"
            : isTargetVictim
              ? "bg-rose-950/40 border-rose-600 shadow-[0_0_15px_rgba(220,38,38,0.4)]"
              : isArrested
                ? "bg-slate-900/80 border-2 border-slate-400 shadow-[inset_0_1px_0_rgba(248,250,252,0.28),0_0_16px_rgba(148,163,184,0.3)] z-20"
                : isExonerated
                  ? "bg-gradient-to-b from-sky-950/45 to-background-surface border-dashed border-sky-500/60 shadow-[0_0_10px_rgba(56,189,248,0.2)]"
                  : "bg-[image:var(--neo-card-fill)] border-[color:var(--neo-card-edge)] hover:border-[color:var(--neo-card-edge-hover)] shadow-neo-card"
      } ${neighborHighlightColor ? `${neighborHighlightColor} z-10` : ""} ${
        isMyCharacter && active
          ? myRoleColor === "red"
            ? "ring-2 ring-rose-500 z-20"
            : "ring-2 ring-blue-500 z-20"
          : ""
      } ${
        isHandPreview && active
          ? "border-white ring-2 ring-white scale-[1.06] shadow-[0_0_24px_rgba(255,255,255,0.45)] z-40"
          : isSelected && active
            ? `${neighborHighlightColor ? "" : "border-white "}ring-2 ring-white z-30`
            : ""
      }`}
    >
      {/* Тонкий стеклянный блик на верхней кромке карточки (Glassmorphism Neo-Noir) */}
      <div className="absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-white/[0.1] to-transparent pointer-events-none rounded-t-neo-card-compact sm:rounded-t-neo-control z-base" />

      {/* Подсветка зоны 3x3: соседи персонажа (ровный пунктир без изменения толщины рамки и эффекта вдавливания) */}
      {active && neighborRole && !isMyCharacter && (
        <div
          data-testid="neighbor-highlight"
          className={`absolute inset-0 rounded-neo-card-compact sm:rounded-neo-control pointer-events-none z-10 border border-dashed ${
            neighborRole === "red"
              ? "border-rose-500/80"
              : neighborRole === "blue"
                ? "border-blue-500/80"
                : myRoleColor === "red"
                  ? "border-rose-500/80"
                  : "border-blue-500/80"
          }`}
        />
      )}

      {/* Подсветка центра зоны 3x3: тактическая рамка-видоискатель секретного персонажа игрока */}
      {isMyCharacter && active && (
        <div
          data-testid="my-character-highlight"
          style={{ "--neo-vf-color": myRoleColor === "red" ? "var(--neo-viewfinder-threat)" : "var(--neo-viewfinder-law)" } as React.CSSProperties}
          className={`absolute inset-0 rounded-neo-card-compact sm:rounded-neo-control pointer-events-none z-20 border ${
            myRoleColor === "red"
              ? "border-rose-500/60"
              : "border-blue-500/60"
          }`}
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
            className={`absolute inset-0 flex items-center justify-center pointer-events-none z-0 transition-[filter,opacity] duration-700 ease-out motion-reduce:transition-none ${
              isDead ? "grayscale contrast-110 brightness-50" : ""
            }`}
          >
            {imageAsset && !imgError ? (
              <img
                src={imageAsset}
                alt={character.name}
                draggable={false}
                className={`w-full h-full object-cover object-top rounded-neo-card-compact pointer-events-none select-none transition-[filter,opacity] duration-700 ease-out motion-reduce:transition-none ${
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
            } ${
              isArrested && !(isDead && (isSecretService || character.unmaskedSpyIndex !== undefined))
                ? "px-1 py-[1px] rounded bg-background-main/90 border border-slate-400/45 text-slate-100"
                : isDead
                  ? isSecretService || character.unmaskedSpyIndex !== undefined
                    ? "text-[#e6b8ae] line-through"
                    : "text-zinc-400 line-through"
                  : isExonerated
                    ? "text-sky-300"
                    : "text-zinc-300"
            }`}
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

      <div className="character-name-plate absolute bottom-0 inset-x-0 z-30 flex flex-col items-center justify-end pointer-events-none transform-none">
        <span
          title={character.name}
          className={`character-name w-full text-center flex flex-col items-center text-[11px] xl:text-xs 2xl:text-sm font-bold text-zinc-200 leading-[1.02] md:leading-[1.08] tracking-tighter uppercase px-0.5 sm:px-1 py-[1px] rounded-b-neo-card-compact bg-gradient-to-t from-black/90 via-black/75 to-black/40 transform-none break-normal whitespace-pre-line hyphens-none select-none ${
            isDead
              ? isSecretService || character.unmaskedSpyIndex !== undefined
                ? "text-[#e6b8ae] line-through"
                : isArrested
                  ? "text-slate-100"
                  : "text-rose-300/85 line-through"
              : isArrested
                ? "text-slate-100"
                : isTargetVictim
                  ? "text-rose-300"
                  : isExonerated
                    ? "text-sky-200"
                    : ""
          }`}
        >
          {character.name.includes(" ") ? character.name.replace(" ", "\n") : character.name}
        </span>
      </div>
    </motion.div>
  );
};

export const CharacterCard = memo(CharacterCardComponent, areCharacterCardPropsEqual);
