import { useTranslation } from "../i18n/context";
import React, { useState } from "react";
import type { Character } from "../types/game";

export interface InspectorChoiceModalProps {
  isOpen: boolean;
  isPVP: boolean;
  inspectorChoices: Character[];
  characterImages: Record<string, { default: string }>;
  onSelectInspectorRole: (id: string) => void;
  selectedId?: string | null;
  onSelectId?: (id: string | null) => void;
}

export const InspectorChoiceModal: React.FC<InspectorChoiceModalProps> = ({
  isOpen,
  isPVP,
  inspectorChoices,
  characterImages,
  onSelectInspectorRole,
  selectedId: controlledSelectedId,
  onSelectId,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const titleId = React.useId();
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isPassConfirmed, setIsPassConfirmed] = useState(false);

  const selectedId = controlledSelectedId !== undefined ? controlledSelectedId : internalSelectedId;
  const setSelectedId = (id: string | null) => {
    if (onSelectId) onSelectId(id);
    else setInternalSelectedId(id);
  };

  if (!isOpen || !inspectorChoices || inspectorChoices.length === 0) {
    return null;
  }

  const handleConfirm = () => {
    if (!selectedId) return;
    onSelectInspectorRole(selectedId);
    setSelectedId(null);
    setIsMinimized(false);
    setIsPassConfirmed(false);
  };

  return (
    <div className="fixed inset-0 z-popover flex flex-col items-center justify-center p-3 sm:p-4 select-none pointer-events-none overflow-hidden">
      {isPVP && !isPassConfirmed ? (
        <div className="absolute inset-0 bg-neo-scrim/90 sm:backdrop-blur-xl flex items-center justify-center p-3 sm:p-4 pointer-events-auto">
          <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md h-[min(560px,calc(100dvh-2rem))] neo-modal-dossier rounded-neo-panel p-5 sm:p-6 text-center flex flex-col justify-between items-center relative overflow-hidden">
            <div className="neo-modal-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-h-0 w-full flex flex-col items-center justify-start overflow-y-auto custom-scrollbar">
              <div className="my-auto w-full flex flex-col items-center">
              <div
                style={{ "--neo-vf-color": "var(--neo-viewfinder-law)" } as React.CSSProperties}
                className="relative z-10 w-16 h-16 rounded-xl bg-blue-950/45 border border-blue-500/45 flex items-center justify-center text-blue-400 mb-5 shrink-0"
              >
                <span className="neo-vf-corner neo-vf-tl" />
                <span className="neo-vf-corner neo-vf-tr" />
                <span className="neo-vf-corner neo-vf-bl" />
                <span className="neo-vf-corner neo-vf-br" />
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-8 h-8">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </div>
              <div className="relative z-10 neo-clearance-tag neo-clearance-tag--law mb-2.5">
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-blue-200 uppercase tracking-wider">
                  {g.classifiedInformation}
                </span>
              </div>
              <h2 id={titleId} className="relative z-10 text-xl font-display font-bold text-zinc-100 uppercase tracking-wider mb-2">
                {g.passTheDeviceToTheOperative}
              </h2>
              <p className="relative z-10 text-[11px] font-medium tracking-normal text-zinc-300 uppercase leading-relaxed max-w-xs">
                {g.makeSureTheManiacCanTSee}
              </p>
              </div>
            </div>
            <div className="relative z-10 w-full neo-dossier-perforation pt-3 mt-3 shrink-0">
              <button
                type="button"
                onClick={() => setIsPassConfirmed(true)}
                className="w-full h-12 min-h-[44px] touch-manipulation neo-button-primary text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shrink-0 shadow-lg"
              >
                <span>{g.onlyICanSeeTheScreen}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div
            className={`absolute inset-0 bg-neo-scrim/40 transition-opacity duration-500 ease-out pointer-events-auto ${
              isMinimized ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
            onClick={() => setIsMinimized(true)}
          />

          <div
            aria-hidden={!isMinimized}
            {...(!isMinimized ? { inert: "" } : {})}
            className={`absolute bottom-8 transition-[transform,opacity] duration-500 ease-out transform pointer-events-auto flex items-center gap-2 ${
              isMinimized ? "translate-y-0 opacity-100" : "translate-y-20 opacity-0 pointer-events-none"
            }`}
          >
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              className="min-h-[44px] px-4 neo-button-secondary rounded-xl shadow-lg flex items-center justify-center gap-2 text-zinc-200 font-bold uppercase tracking-wider text-[11px] transition cursor-pointer"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
              <span>{g.chooseIdentity}</span>
            </button>
            {selectedId && (
              <button
                type="button"
                onClick={handleConfirm}
                className="min-h-[44px] px-4 neo-button-primary text-white font-black uppercase tracking-wider text-[11px] rounded-xl shadow-md flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
              >
                <span>{g.confirm}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5">
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </button>
            )}
          </div>

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-hidden={isMinimized}
            {...(isMinimized ? { inert: "" } : {})}
            className={`relative w-full max-w-md h-[min(560px,calc(100dvh-2rem))] neo-modal-dossier rounded-neo-panel p-5 sm:p-6 flex flex-col justify-between text-center overflow-hidden transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] transform pointer-events-auto ${
              isMinimized ? "translate-y-[110%] opacity-0" : "translate-y-0 opacity-100"
            }`}
          >
            <div className="neo-modal-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-y-auto custom-scrollbar pr-0.5">
              <div className="flex justify-between items-center gap-2 mb-2.5 shrink-0">
                <span className="text-[11px] font-mono font-bold text-blue-300 uppercase tracking-wider">
                  {g.fieldAssignment}
                </span>
                <button
                  type="button"
                  onClick={() => setIsMinimized(true)}
                  className="min-h-[44px] text-[11px] font-bold text-zinc-200 hover:text-white uppercase tracking-wider flex items-center gap-1.5 neo-button-secondary px-3 py-1.5 rounded-lg transition cursor-pointer touch-manipulation"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 shrink-0">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  {g.inspectBoard}
                </button>
              </div>
              <h2 id={titleId} className="text-xl font-display font-bold text-zinc-100 uppercase tracking-wider mb-1.5 shrink-0">
                {g.chooseASecretIdentity1Of4}
              </h2>
              <p className="text-[11px] font-medium tracking-normal text-zinc-300 mb-4 uppercase shrink-0">
                {g.theOther3CardsBecomeYourAlibi}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full pb-1">
              {inspectorChoices.map((char) => {
                const isSelected = selectedId === char.id;
                const charNum = `#${char.id.replace("c", "").padStart(2, "0")}`;
                const img =
                  characterImages[`../assets/characters/${char.id}.webp`]?.default ||
                  characterImages[`./assets/characters/${char.id}.webp`]?.default;

                return (
                  <button
                    type="button"
                    key={char.id}
                    onClick={() => setSelectedId(char.id)}
                    className={`neo-clue-slip group cursor-pointer select-none active:scale-[0.98] touch-manipulation ${
                      isSelected
                        ? "!border-blue-500 ring-1 ring-blue-500/70 shadow-[0_0_20px_rgba(37,99,235,0.35)]"
                        : ""
                    }`}
                  >
                    <div className="neo-clue-stub" aria-hidden="true">
                      <span className="neo-clue-stub-num">{charNum}</span>
                    </div>
                    <div className="neo-clue-body">
                      <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                        <span>{charNum}</span>
                        {isSelected && (
                          <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(37,99,235,0.9)]" />
                        )}
                      </div>
                      <div className="relative z-10 flex items-center gap-2.5 my-1.5">
                        {img && (
                          <div className="w-10 h-12 rounded-md overflow-hidden shrink-0 border border-white/15 bg-background-main">
                            <img
                              src={img}
                              alt={char.name}
                              className="w-full h-full object-cover object-top grayscale contrast-125 opacity-90 pointer-events-none"
                            />
                          </div>
                        )}
                        <div
                          className={`font-display text-[15px] font-bold uppercase tracking-wide leading-tight break-words ${
                            isSelected ? "text-blue-200" : "text-white"
                          }`}
                        >
                          {char.name}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            </div>
            <div className="relative z-10 w-full neo-dossier-perforation pt-3 mt-3 shrink-0">
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!selectedId || !inspectorChoices.some((c) => c.id === selectedId)}
                className="w-full h-12 min-h-[44px] touch-manipulation neo-button-primary disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer shadow-lg flex items-center justify-center gap-2 shrink-0"
              >
                <span>{g.confirmIdentity}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
