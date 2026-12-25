import { getCharacterName } from "../i18n/characterNames";
import { useTranslation } from "../i18n/context";
import React from "react";
import { ALL_CHARACTERS } from "../constants/characters";
import { ArchiveState } from "./ui/ArchiveState";

export interface ThiefHandProps {
  handIds: string[];
  previewId?: string | null;
  isThiefTurn: boolean;
  onFastDisguise: (id: string) => void;
  characterImages?: Record<string, { default: string }>;
}

const MaskIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4 shrink-0" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <path d="M2 12c0-4 4-7 10-7s10 3 10 7-4 7-10 7-10-3-10-7Z" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="15" cy="12" r="2" />
  </svg>
);

const PaperclipIcon: React.FC<{ className?: string }> = ({ className = "w-3.5 h-6" }) => (
  <svg viewBox="0 0 24 36" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <path d="M16 4v19a5 5 0 0 1-10 0V8a3 3 0 0 1 6 0v14a1.5 1.5 0 0 1-3 0V10" />
  </svg>
);

const SwapIcon: React.FC<{ className?: string }> = ({ className = "w-3.5 h-3.5 shrink-0" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </svg>
);

export const ThiefHand: React.FC<ThiefHandProps> = ({
  handIds,
  previewId,
  isThiefTurn,
  onFastDisguise,
  characterImages,
}) => {
  const { lang, t: { gameplay: g } } = useTranslation();
  const canView = isThiefTurn;

  // Безопасный список карт
  const validCards = (handIds ?? []).map((id) => {
    const char = ALL_CHARACTERS.find((c) => c.id === id);
    const num = id?.replace("c", "").padStart(2, "0") ?? "--";
    return {
      id,
      name: char ? getCharacterName(char, lang) : id ?? g.unknown,
      num,
    };
  });

  return (
    <div
      data-testid="thief-hand"
      className="w-full neo-panel border border-rose-600/35 rounded-neo-panel p-3.5 sm:p-4 shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-dashed border-white/15">
        <span className="inline-flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-rose-200">
          <MaskIcon className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{g.thiefSMasks}</span>
        </span>
        {canView ? (
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-200 bg-background-surface px-2 py-0.5 rounded border border-rose-600/45 shrink-0">
            {validCards.length} {g.cards}
          </span>
        ) : (
          <span
            data-testid="thief-closed-badge"
            className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-300 bg-background-surface px-2 py-1 rounded border border-white/15 shrink-0"
          >
            {g.lockedOpponentSTurn}
          </span>
        )}
      </div>

      {canView &&
        (validCards.length === 0 ? (
          <ArchiveState
            compact
            variant="empty"
            tone="threat"
            title={g.outOfMasks}
            description={g.noDisguiseCardsLeftInYourHand}
          />
        ) : (
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {validCards.map((card) => {
              const charNum = `#${card.num}`;
              const img = characterImages
                ? characterImages[`./assets/characters/${card.id}.webp`]?.default ||
                  characterImages[`../assets/characters/${card.id}.webp`]?.default
                : null;
              return (
                <button
                  type="button"
                  key={card.id}
                  data-testid={`thief-mask-card-${card.id}`}
                  aria-pressed={previewId === card.id}
                  onClick={() => onFastDisguise(card.id)}
                  className="neo-clue-slip aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-white group cursor-pointer select-none active:scale-[0.98] touch-manipulation hover:!border-rose-500/80"
                >
                  {/* Перфорированный левый корешок с номером #XX */}
                  <div className="neo-clue-stub" aria-hidden="true">
                    <span className="neo-clue-stub-num !text-rose-300">{charNum}</span>
                  </div>

                  {/* Металлическая скрепка в верхнем правом углу */}
                  <span className="absolute -top-0.5 right-2.5 text-rose-200/55 pointer-events-none z-10">
                    <PaperclipIcon />
                  </span>

                  {/* Основное поле карточки с двойной чернильной рамкой */}
                  <div className="neo-clue-body">
                    <div className="relative z-10 flex items-center justify-between gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                      <span>{g.mask}</span>
                      <span className="sr-only">{charNum}</span>
                    </div>

                    <div className="relative z-10 flex items-center gap-2.5 my-1.5">
                      {img && (
                        <div className="w-10 h-12 rounded-md overflow-hidden shrink-0 border border-white/15 bg-background-main">
                          <img
                            src={img}
                            alt=""
                            className="w-full h-full object-cover object-top grayscale contrast-125 opacity-90 pointer-events-none"
                          />
                        </div>
                      )}
                      <div className="font-display text-[15px] font-bold text-white group-hover:text-rose-200 uppercase tracking-wide leading-tight whitespace-normal break-words">
                        {card.name}
                      </div>
                    </div>

                    <div className="relative z-10 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-rose-300 group-hover:text-rose-200">
                      <span>{g.changeMask}</span>
                      <SwapIcon />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        ))}
    </div>
  );
};
