import { useTranslation } from "../../i18n/context";
import React from "react";
import type { Character } from "../../types/game";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import { RoleRevealIcons } from "./RoleRevealIcons";

export interface DetectiveChoiceStepProps {
  inspectorChoices: Character[];
  selectedInspectorId: string | null;
  onSelectInspectorId: (id: string) => void;
  onConfirmChoices: () => void;
}

export const DetectiveChoiceStep: React.FC<DetectiveChoiceStepProps> = ({
  inspectorChoices,
  selectedInspectorId,
  onSelectInspectorId,
  onConfirmChoices,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
    <>
      <div className="relative z-10 flex flex-col items-center flex-1 justify-start w-full min-h-0 overflow-y-auto custom-scrollbar pr-0.5">
        <div className="neo-clearance-tag neo-clearance-tag--law mb-2">
          <div className="neo-clearance-spine" aria-hidden="true" />
          <span className="relative z-10 px-3 py-1 text-[11px] font-mono font-bold text-blue-200 uppercase tracking-wider">
            {g.chooseIdentity1Of4}
          </span>
        </div>
        <p className="text-[11px] font-mono text-zinc-400 mb-4 uppercase tracking-wider">
          {g.theOther3CardsBecomeYourAlibi}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
          {inspectorChoices.map((char) => {
            const isSelected = selectedInspectorId === char.id;
            const charNum = `#${char.id.replace("c", "").padStart(2, "0")}`;
            const img = char.id
              ? getCharacterPortraitPath(char.id)
              : null;
            return (
              <button
                type="button"
                key={char.id}
                onClick={() => onSelectInspectorId(char.id)}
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
                      <div className="w-10 h-12 rounded-neo-card-compact overflow-hidden shrink-0 border border-white/15 bg-background-main">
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
      <div className="relative z-10 pt-3 mt-3 w-full shrink-0 neo-dossier-perforation">
        <button
          onClick={onConfirmChoices}
          disabled={!selectedInspectorId}
          className="w-full h-12 min-h-[44px] touch-manipulation neo-button-primary text-white text-xs font-black uppercase tracking-widest rounded-xl transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          <span>{g.confirmIdentity}</span> <RoleRevealIcons.ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </>
  );
};
