// src/components/duel/DuelCandidatesSheet.tsx
import { useMemo } from "react";
import type { DuelCharacter, DuelHistoryEntry } from "../../types/duel";
import type { Role } from "../../types/game";
import { filterCandidates } from "../../utils/duelLogic";
import { characterImages } from "../../constants/characterImages";
import { Modal } from "../ui/Modal";

interface DuelCandidatesSheetProps {
  isOpen: boolean;
  onClose: () => void;
  allCharacters: DuelCharacter[];
  history: DuelHistoryEntry[];
  playerRole: Role;
  onSelectCandidate?: (characterId: string) => void;
}

const Icons = {
  X: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  Alert: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
};

export const DuelCandidatesSheet = ({
  isOpen,
  onClose,
  allCharacters,
  history,
  playerRole,
  onSelectCandidate,
}: DuelCandidatesSheetProps) => {
  const candidates = useMemo(() => {
    return filterCandidates(allCharacters, history, playerRole);
  }, [allCharacters, history, playerRole]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="sheet"
      maxWidthClassName="max-w-2xl"
      overlayClassName="bg-neo-scrim/90 sm:bg-neo-scrim/85 sm:backdrop-blur-md"
      className="neo-modal-dossier rounded-t-neo-panel-large p-5 max-h-[85dvh] flex flex-col text-left"
    >
        {/* Swipe Indicator */}
        <div className="w-12 h-1 bg-zinc-700 rounded-full mx-auto mb-4 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between mb-4 shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-black uppercase tracking-widest text-zinc-100">
              Досье
            </h2>
            <div className="neo-clearance-tag neo-clearance-tag--law">
              <span className="neo-clearance-spine" />
              <span className="text-xs font-medium tracking-normal text-blue-200 px-2.5 py-1">
                Кандидаты: <span className="font-bold tabular-nums">{candidates.length}</span> из <span className="font-bold tabular-nums">{allCharacters.length}</span>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="text-zinc-400 hover:text-zinc-200 transition cursor-pointer min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl touch-manipulation"
          >
            <Icons.X />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 min-h-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {candidates.length === 0 ? (
            <div className="neo-dossier-folder neo-dossier-folder--threat flex-col items-center justify-center py-12 px-6 text-center mt-4">
              <div className="text-rose-500 mb-3">
                <Icons.Alert />
              </div>
              <h3 className="text-sm font-black text-rose-400 uppercase tracking-widest mb-2">
                Противоречие данных
              </h3>
              <p className="text-xs text-zinc-300 leading-relaxed font-medium tracking-normal">
                Список кандидатов пуст. Проверьте историю ответов соперника — возможно, он допустил ошибку или намеренно солгал.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
              {candidates.map((char) => {
                const imageAsset = characterImages[`../../assets/characters/${char.id}.webp`]?.default;
                const num = char.id.replace("c", "").padStart(2, "0");

                return (
                  <div
                    key={char.id}
                    onClick={() => {
                      if (onSelectCandidate) {
                        onSelectCandidate(char.id);
                        onClose();
                      }
                    }}
                    className={`relative aspect-[3/4] rounded-neo-card overflow-hidden border border-white/15 bg-background-surface flex flex-col justify-end p-2 shadow-md group ${
                      onSelectCandidate ? "cursor-pointer hover:border-blue-500/60 hover:shadow-[0_0_15px_rgba(37,99,235,0.25)] transition-[border-color,box-shadow]" : ""
                    }`}
                  >
                    <span className="neo-vf-corner neo-vf-tl opacity-60 group-hover:opacity-100 transition-opacity" />
                    <span className="neo-vf-corner neo-vf-tr opacity-60 group-hover:opacity-100 transition-opacity" />
                    <span className="neo-vf-corner neo-vf-bl opacity-60 group-hover:opacity-100 transition-opacity" />
                    <span className="neo-vf-corner neo-vf-br opacity-60 group-hover:opacity-100 transition-opacity" />
                    {imageAsset ? (
                      <img
                        src={imageAsset}
                        alt={char.name}
                        className="absolute inset-0 w-full h-full object-cover opacity-60 grayscale contrast-125 group-hover:scale-105 transition-transform duration-500 pointer-events-none"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-zinc-500 font-mono text-[11px]">
                        Нет фото
                      </div>
                    )}
                    <div className="absolute bottom-0 inset-x-0 h-1/2 bg-gradient-to-t from-zinc-950 via-zinc-950/80 to-transparent pointer-events-none" />
                    
                    <div className="relative z-10 flex flex-col pointer-events-none">
                      <span className="text-[11px] font-mono text-blue-300 mb-0.5">
                        #{num}
                      </span>
                      <span className="text-[11px] font-black text-zinc-100 uppercase tracking-wider leading-tight whitespace-normal break-words">
                        {char.name}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
    </Modal>
  );
};