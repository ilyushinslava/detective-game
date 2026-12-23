import { useTranslation } from "../../i18n/context";
import React, { useState } from "react";
import type { GameModeType, Role } from "../../types/game";
import { RoleRevealIcons } from "./RoleRevealIcons";

export interface ActionTile {
  id: string;
  label: string;
  icon: React.ReactNode;
  desc: string;
}

export interface ActionTilesGridProps {
  mode: GameModeType;
  role: Role | string;
}

export const ActionTilesGrid: React.FC<ActionTilesGridProps> = ({ mode, role }) => {
  const { t: { gameplay: g } } = useTranslation();
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  const tiles: ActionTile[] = [];
  const isRed = role === "KILLER" || role === "SPY_P1";
  const colorClass = isRed ? "text-rose-400" : "text-blue-400";

  if (mode === "LINE_UP") {
    // Очная ставка — дуэль вопросов: у обеих сторон одинаковый набор действий.
    tiles.push({
      id: "duel_ask",
      label: g.question,
      icon: <RoleRevealIcons.Info className={`w-6 h-6 ${colorClass}`} />,
      desc: g.askAboutAppearanceClothingOrAccessoriesYes,
    });
    tiles.push({
      id: "duel_accuse",
      label: g.accusationLabel,
      icon: <RoleRevealIcons.Target className={`w-6 h-6 ${colorClass}`} />,
      desc: g.identifyYourOpponentACorrectGuessWins,
    });
    tiles.push({
      id: "duel_dossier",
      label: g.file,
      icon: <RoleRevealIcons.Folder className={`w-6 h-6 ${colorClass}`} />,
      desc: g.crossOffCandidatesBasedOnYourOpponent,
    });
  } else if (mode === "MANIAC_VS_OPERATIVE") {
    if (isRed) {
      tiles.push({
        id: "target_kill",
        label: g.eliminate,
        icon: <RoleRevealIcons.Target className="w-6 h-6 text-rose-400" />,
        desc: g.eliminateTheCurrentTargetInTheOrder,
      });
      tiles.push({
        id: "shift",
        label: g.maneuverLabel,
        icon: <RoleRevealIcons.Shift className="w-6 h-6 text-rose-500" />,
        desc: g.shiftARowOrColumnBy1,
      });
      tiles.push({
        id: "escape",
        label: g.disguiseLabel,
        icon: <RoleRevealIcons.Eye className="w-6 h-6 text-rose-400" />,
        desc: g.drawACardAndChangeYourSecret,
      });
    } else {
      tiles.push({
        id: "accuse",
        label: g.arrestLabel,
        icon: <RoleRevealIcons.Shield className="w-6 h-6 text-blue-400" />,
        desc: g.accuseANeighborIfItSThe,
      });
      tiles.push({
        id: "shift",
        label: g.maneuverLabel,
        icon: <RoleRevealIcons.Shift className="w-6 h-6 text-blue-400" />,
        desc: g.shiftARowOrColumnBy1,
      });
      tiles.push({
        id: "alibi",
        label: g.alibiCheck,
        icon: <RoleRevealIcons.Folder className="w-6 h-6 text-blue-400" />,
        desc: g.playEvidenceFromYourHandOntoThe,
      });
    }
  } else if (mode === "THIEF_HUNT") {
    if (isRed) {
      tiles.push({
        id: "steal",
        label: g.steal,
        icon: <RoleRevealIcons.Coins className="w-6 h-6 text-zinc-300" />,
        desc: g.stealFromASafeInYourCell,
      });
      tiles.push({
        id: "shift",
        label: g.maneuverLabel,
        icon: <RoleRevealIcons.Shift className="w-6 h-6 text-rose-500" />,
        desc: g.shiftARowOrColumnBy1,
      });
      tiles.push({
        id: "disguise_thief",
        label: g.disguiseLabel,
        icon: <RoleRevealIcons.Eye className="w-6 h-6 text-zinc-300" />,
        desc: g.drawACardAndChangeYourSecret,
      });
    } else {
      tiles.push({
        id: "accuse_thief",
        label: g.arrestLabel,
        icon: <RoleRevealIcons.Shield className="w-6 h-6 text-blue-400" />,
        desc: g.accuseANeighborOfYourSecretIdentity,
      });
      tiles.push({
        id: "shift",
        label: g.maneuverLabel,
        icon: <RoleRevealIcons.Shift className="w-6 h-6 text-blue-400" />,
        desc: g.shiftARowOrColumnBy1,
      });
      tiles.push({
        id: "patrol",
        label: g.callPatrol,
        icon: <RoleRevealIcons.Badge className="w-6 h-6 text-blue-400" />,
        desc: g.replaceAVisibleOfficerWithACard,
      });
    }
  } else if (mode === "SECRET_SERVICE") {
    tiles.push({
      id: "capture_spy",
      label: g.expose,
      icon: <RoleRevealIcons.Target className={`w-6 h-6 ${isRed ? "text-rose-400" : "text-blue-400"}`} />,
      desc: g.revealANearbySuspectTakeIntelIf,
    });
    tiles.push({
      id: "shift",
      label: g.maneuverLabel,
      icon: <RoleRevealIcons.Shift className={`w-6 h-6 ${isRed ? "text-rose-500" : "text-blue-400"}`} />,
      desc: g.shiftARowOrColumnBy1,
    });
    tiles.push({
      id: "interrogate_spy",
      label: g.witnessInterview,
      icon: <RoleRevealIcons.Radar className={`w-6 h-6 ${isRed ? "text-rose-400" : "text-blue-400"}`} />,
      desc: g.findOutIfYourOpponentSSecret,
    });
  }

  const selectedTile = tiles.find((t) => t.id === activeTooltip);

  return (
    <div className="w-full mt-3 text-left">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-300">
          {g.availableActions}
        </span>
        <span className="text-[11px] font-sans text-zinc-400 font-medium flex items-center gap-1">
          <RoleRevealIcons.Info className="w-3.5 h-3.5 text-zinc-400 shrink-0" /> {g.tapForDetails}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 w-full">
        {tiles.map((t) => {
          const isCurrent = activeTooltip === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTooltip((prev) => (prev === t.id ? null : t.id))}
              className={`neo-dossier-folder flex-col items-center justify-center gap-2 px-1.5 py-3 sm:px-3 text-center cursor-pointer min-h-[76px] active:scale-[0.98] ${
                isCurrent
                  ? isRed
                    ? "neo-dossier-folder--threat ring-1 ring-rose-500/70"
                    : "neo-dossier-folder--law ring-1 ring-blue-500/70"
                  : "hover:border-white/30"
              }`}
            >
              <span className="relative z-10">{t.icon}</span>
              <span className="relative z-10 text-[11px] font-display font-bold text-zinc-100 uppercase sm:tracking-wider leading-tight break-words">
                {t.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Плашка пояснения выбранного действия */}
      {selectedTile && (
        <div
          className={`mt-2.5 neo-dossier-folder ${
            isRed ? "neo-dossier-folder--threat" : "neo-dossier-folder--law"
          } animate-fadeIn`}
        >
          <div className="neo-dossier-folder-spine" aria-hidden="true" />
          <div className="relative z-10 p-3 text-xs text-zinc-200 font-medium tracking-normal text-left leading-relaxed">
            <b className="text-white uppercase font-bold block mb-0.5">{selectedTile.label}:</b>
            {selectedTile.desc}
          </div>
        </div>
      )}
    </div>
  );
};
