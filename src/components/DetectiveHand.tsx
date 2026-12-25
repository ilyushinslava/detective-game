import { useTranslation } from "../i18n/context";
import React from "react";
import type { Character } from "../types/game";
import { ArchiveState } from "./ui/ArchiveState";

export interface DetectiveHandProps {
  handIds: string[];
  previewId?: string | null;
  allCharacters?: Character[];
  isDetectiveTurn: boolean;
  onExonerateFromHand: (id: string) => void;
  characterImages?: Record<string, { default: string }>;
  /** Идентификаторы карт с уже активным/разыгранным алиби для отображения ленты-штампа. */
  stampedIds?: string[];
}

const FolderIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4 shrink-0" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </svg>
);

const PaperclipIcon: React.FC<{ className?: string }> = ({ className = "w-3.5 h-6" }) => (
  <svg viewBox="0 0 24 36" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <path d="M16 4v19a5 5 0 0 1-10 0V8a3 3 0 0 1 6 0v14a1.5 1.5 0 0 1-3 0V10" />
  </svg>
);

const ShieldIcon: React.FC<{ className?: string }> = ({ className = "w-3.5 h-3.5 shrink-0" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

export const DetectiveHand: React.FC<DetectiveHandProps> = ({
  handIds,
  previewId,
  allCharacters = [],
  isDetectiveTurn,
  onExonerateFromHand,
  characterImages,
  stampedIds = [],
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const canView = isDetectiveTurn;
  const safeList = handIds ?? [];
  const stampedSet = new Set(stampedIds);

  return (
    <div
      data-testid="detective-hand"
      className="w-full neo-panel border border-white/15 rounded-neo-panel p-3.5 sm:p-4 shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-dashed border-white/15">
        <span className="inline-flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-blue-200">
          <FolderIcon className="w-4 h-4 text-blue-400 shrink-0" />
          <span>{g.evidenceFile}</span>
        </span>
        {canView ? (
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-200 bg-background-surface px-2 py-0.5 rounded border border-blue-600/45 shrink-0">
            {safeList.length} {g.cards}
          </span>
        ) : (
          <span
            data-testid="dossier-closed-badge"
            className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-300 bg-background-surface px-2 py-1 rounded border border-white/15 shrink-0"
          >
            {g.lockedOpponentSTurn}
          </span>
        )}
      </div>

      {canView &&
        (safeList.length === 0 ? (
          <ArchiveState
            compact
            variant="empty"
            tone="law"
            title={g.emptyFile}
            description={g.allAlibiCardsHaveBeenPlayed}
          />
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {safeList.map((id) => {
            const char = allCharacters.find((c) => c.id === id);
            const charNum = `#${id.replace("c", "").padStart(2, "0")}`;
            const isStamped = Boolean(char?.isExonerated || stampedSet.has(id));
            const img = characterImages
              ? characterImages[`./assets/characters/${id}.webp`]?.default ||
                characterImages[`../assets/characters/${id}.webp`]?.default
              : null;
            return (
              <button
                type="button"
                key={id}
                data-testid={`dossier-card-${id}`}
                data-alibi-stamped={isStamped ? "true" : undefined}
                aria-pressed={previewId === id}
                onClick={() => onExonerateFromHand(id)}
                className="neo-clue-slip aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-white group cursor-pointer select-none active:scale-[0.98] touch-manipulation"
              >
                {/* Перфорированный левый корешок с номером #XX */}
                <div className="neo-clue-stub" aria-hidden="true">
                  <span className="neo-clue-stub-num">{charNum}</span>
                </div>

                {/* Металлическая скрепка в верхнем правом углу */}
                <span className="absolute -top-0.5 right-2.5 text-blue-200/55 pointer-events-none z-10">
                  <PaperclipIcon />
                </span>

                {/* Основное поле карточки с двойной чернильной рамкой */}
                <div className="neo-clue-body">
                  <div className="relative z-10 flex items-center justify-between gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    <span>{g.lead}</span>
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
                    <div className="font-display text-[15px] font-bold text-white group-hover:text-blue-200 uppercase tracking-wide leading-tight whitespace-normal break-words">
                      {char?.name ?? id}
                    </div>
                  </div>

                  <div className="relative z-10 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-blue-300 group-hover:text-blue-200">
                    <ShieldIcon />
                    <span>{g.checkAlibi}</span>
                  </div>
                </div>

                {/* Диагональная сапфировая лента-штамп при активном/разыгранном алиби */}
                {isStamped && (
                  <div className="neo-clue-stamp-layer" data-testid={`dossier-alibi-stamp-${id}`}>
                    <div className="neo-stamp-band neo-stamp-band--alibi">
                      <span className="neo-stamp-band-text">{g.alibi}</span>
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
        ))}
    </div>
  );
};
