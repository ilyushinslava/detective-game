import { useTranslation } from "../../i18n/context";
import type { TranslationSchema } from "../../i18n/types";
import { useEffect, useRef, useState } from 'react';
import type { GameModeType } from '../../types/game';
import { soundManager } from '../../utils/audio';

function labels(g: TranslationSchema["gameplay"]) {
  return {
    MANIAC_VS_OPERATIVE: [
      g.theBackDoorCameraCaughtAFigure,
      g.aFreshFootprintAndATornTransit,
      g.dispatchReportedAShortCircuitInThe,
      g.aWitnessAtTheNightPharmacySaw,
      g.forensicsFoundStreetClayByTheFire,
    ],
    THIEF_HUNT: [
      g.aSafeSensorPickedUpAMagnetic,
      g.suedeGloveFibersOnADrainpipeSuggest,
      g.aPatrolFoundADiscardedCoinCase,
      g.aPawnshopCameraCaughtSomeoneHurriedlyChanging,
    ],
    SECRET_SERVICE: [
      g.aReceiverPickedUpACodedMessage,
      g.anEmptyBriefcaseWithAFalseBottom,
      g.surveillanceSpottedADeadDropUnderA,
      g.securityFoundAForgedPassBearingThe,
    ],
    LINE_UP: [
      g.aKeyWitnessNarrowedTheSearchThe,
      g.archiveRecordsContradictTheSuspectSAccount,
      g.aFacialIdentificationExpertSpottedDistinctiveClothing,
    ],
  } satisfies Record<GameModeType, string[]>;
}

interface TvRoundEvidenceProps {
  mode?: GameModeType;
  roundNumber: number;
  isKillerTurn: boolean;
}

export function TvRoundEvidence({
  mode = 'MANIAC_VS_OPERATIVE',
  roundNumber,
  isKillerTurn,
}: TvRoundEvidenceProps) {
  const { t: { gameplay: g } } = useTranslation();
  const ROUND_EVIDENCE_POOL = labels(g);
  const [isOpen, setIsOpen] = useState(false);
  const previousRound = useRef(roundNumber);

  useEffect(() => {
    if (roundNumber !== previousRound.current) {
      previousRound.current = roundNumber;
      setIsOpen(roundNumber > 1);
    }
  }, [roundNumber]);

  const pool = ROUND_EVIDENCE_POOL[mode] || ROUND_EVIDENCE_POOL.MANIAC_VS_OPERATIVE;
  const evidence = pool[(roundNumber - 1 + Number(!isKillerTurn)) % pool.length];

  return (
    <button
      type="button"
      tabIndex={0}
      data-testid="tv-evidence-envelope"
      aria-expanded={isOpen}
      onClick={() => {
        soundManager.play('click');
        setIsOpen((open) => !open);
      }}
      className={`neo-card w-full text-left rounded-neo-panel p-2.5 sm:p-3 shrink-0 cursor-pointer transition-[filter,border-color] hover:brightness-105 focus:ring-2 focus:ring-blue-400/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/90 focus-visible:ring-offset-1 focus-visible:ring-offset-background-main ${
        isOpen ? 'envelope-open' : ''
      }`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <span className="inline-flex items-center space-x-1.5 text-xs font-bold uppercase tracking-wider text-zinc-100">
          <span className="font-display">{g.roundClue}</span>
          <span className="font-mono text-zinc-300">#{roundNumber}</span>
        </span>
        <span className="font-mono text-xs px-2 py-0.5 rounded-neo-card-compact border border-blue-500/50 bg-blue-950/80 text-blue-200 font-bold">
          {isOpen ? g.collapse : g.reveal}
        </span>
      </div>
      <div className="relative mt-2 rounded-neo-control bg-background-surface border border-white/15 pt-5 overflow-hidden">
        <div
          aria-hidden="true"
          className="envelope-flap absolute inset-x-0 top-0 h-5 bg-background-panel border-b border-white/15 rounded-t-neo-control flex items-center justify-center z-20"
        >
          <span className="w-4 h-4 rounded-full bg-rose-800 border border-rose-300/60 shadow flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-200/90" />
          </span>
        </div>
        {isOpen && (
          <p data-testid="tv-evidence-text" className="evidence-slip max-h-10 overflow-y-auto custom-scrollbar sm:max-h-none px-1.5 sm:px-3 pb-1 text-xs sm:text-sm font-sans font-medium text-zinc-200 leading-snug break-words">
            {evidence}
          </p>
        )}
      </div>
    </button>
  );
}
