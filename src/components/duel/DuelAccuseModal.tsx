import { getCharacterName } from "../../i18n/characterNames";
import { useTranslation } from "../../i18n/context";
import type { DuelCharacter } from "../../types/duel";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { characterImages } from "../../constants/characterImages";

interface DuelAccuseModalProps {
  isOpen: boolean;
  targetCharacter: DuelCharacter | null;
  alreadyAccused: boolean;
  remainingAttempts?: number;
  maxAccusations?: number;
  onClose: () => void;
  onConfirmAccusation: () => void;
}

const Icons = {
  Alert: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  Shield: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-8 h-8">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  ),
};

export const DuelAccuseModal = ({
  isOpen,
  targetCharacter,
  alreadyAccused,
  remainingAttempts = 3,
  maxAccusations = 3,
  onClose,
  onConfirmAccusation,
}: DuelAccuseModalProps) => {
  const { lang, t: { gameplay: g } } = useTranslation();
  if (!isOpen || !targetCharacter) return null;

  const imageAsset = characterImages[`../../assets/characters/${targetCharacter.id}.webp`]?.default;
  const num = targetCharacter.id.replace("c", "").padStart(2, "0");

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="danger"
      maxWidth="max-w-sm"
      className="items-center"
    >
      {/* Header Icon */}
      <div className="w-16 h-16 rounded-full bg-rose-950/50 border border-rose-500/50 flex items-center justify-center text-rose-500 mb-4 shadow-[0_0_20px_rgba(225,29,72,0.3)] shrink-0">
        <Icons.Shield />
      </div>

      <h2 className="text-xl font-black uppercase tracking-widest text-zinc-100 mb-1">
        {g.formalAccusation}
      </h2>
      <p className="text-[11px] font-medium tracking-normal text-zinc-400 uppercase mb-5">
        {g.confirmTheSuspectSIdentity}
      </p>

      {/* Target Character Card */}
      <div
        className="relative w-32 aspect-[3/4] rounded-2xl overflow-hidden border-2 border-rose-700/60 bg-background-surface mb-5 shadow-[0_0_30px_rgba(225,29,72,0.2)]"
        style={{ ["--neo-vf-color" as string]: "var(--neo-viewfinder-threat)" }}
      >
        <span className="neo-vf-corner neo-vf-tl" />
        <span className="neo-vf-corner neo-vf-tr" />
        <span className="neo-vf-corner neo-vf-bl" />
        <span className="neo-vf-corner neo-vf-br" />
        {imageAsset ? (
          <img
            src={imageAsset}
            alt={getCharacterName(targetCharacter, lang)}
            className="absolute inset-0 w-full h-full object-cover object-top contrast-105 pointer-events-none"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-zinc-500 font-mono text-xs">
            {g.noPhoto}
          </div>
        )}
        <div className="absolute bottom-0 inset-x-0 h-1/3 bg-gradient-to-t from-background-main/90 via-background-main/40 to-transparent pointer-events-none" />

        <div className="absolute bottom-0 inset-x-0 p-3 flex flex-col items-center pointer-events-none">
          <span className="text-[11px] font-mono text-rose-400 mb-0.5">
            #{num}
          </span>
          <span className="text-xs font-black text-zinc-100 uppercase tracking-wider leading-tight text-center">
            {getCharacterName(targetCharacter, lang)}
          </span>
        </div>
      </div>

      {/* Warning / Error Block */}
      {alreadyAccused ? (
        <div className="w-full neo-dossier-folder mb-5 text-left">
          <span className="neo-dossier-folder-spine" />
          <div className="flex-1 p-3.5 flex items-start gap-3">
            <div className="text-zinc-400 shrink-0 mt-0.5">
              <Icons.Alert />
            </div>
            <div className="flex flex-col">
              <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest mb-1">
                {g.accusationRejected}
              </span>
              <span className="text-[11px] text-zinc-400 font-medium tracking-normal leading-relaxed">
                {g.youAlreadyAccusedThisSuspectRepeatAccusations}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full neo-dossier-folder neo-dossier-folder--threat mb-5 text-left">
          <span className="neo-dossier-folder-spine" />
          <div className="flex-1 p-3.5 flex items-start gap-3 min-w-0">
            <div className="text-rose-500 shrink-0 mt-0.5">
              <Icons.Alert />
            </div>
            <div className="flex flex-col flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1 gap-2">
                <span className="text-[11px] font-black text-rose-400 uppercase tracking-widest">
                  {g.accusationLimit}
                </span>
                <span className="text-[11px] font-mono font-bold text-rose-300 shrink-0">
                  {g.remaining} {remainingAttempts} {g.of} {maxAccusations}
                </span>
              </div>
              <span className="text-[11px] text-zinc-300 font-medium tracking-normal leading-relaxed">
                {remainingAttempts <= 1 ? (
                  <b className="text-rose-400">{g.lastAttemptIfYouReWrongYour}</b>
                ) : (
                  <>{g.ifTheSuspectIsInnocentYouGet} <b className="text-rose-400">{g.penaltyPoint}</b> {g.andLose1Attempt}</>
                )}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="w-full flex flex-col gap-3 neo-dossier-perforation pt-4">
        <Button
          variant="primary-danger"
          fullWidth
          onClick={onConfirmAccusation}
          disabled={alreadyAccused}
          className="uppercase tracking-widest text-xs"
        >
          {g.accuse}
        </Button>
        <Button
          variant="secondary"
          fullWidth
          onClick={onClose}
          className="uppercase tracking-widest text-xs"
        >
          {g.cancel}
        </Button>
      </div>
    </Modal>
  );
};
