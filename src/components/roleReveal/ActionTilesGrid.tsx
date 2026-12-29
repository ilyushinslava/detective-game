import { useTranslation } from "../../i18n/context";
import React, { useEffect, useState } from "react";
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

export const ActionTilesGrid: React.FC<ActionTilesGridProps> = ({
  mode,
  role,
}) => {
  const {
    t: { gameplay: g },
  } = useTranslation();

  const isRed = role === "KILLER" || role === "SPY_P1";
  const tiles: ActionTile[] = [];

  if (mode === "LINE_UP") {
    tiles.push({
      id: "duel_ask",
      label: g.question,
      icon: <RoleRevealIcons.Info className="w-[18px] h-[18px]" />,
      desc: g.askAboutAppearanceClothingOrAccessoriesYes,
    });
    tiles.push({
      id: "duel_accuse",
      label: g.accusationLabel,
      icon: <RoleRevealIcons.Target className="w-[18px] h-[18px]" />,
      desc: g.identifyYourOpponentACorrectGuessWins,
    });
    tiles.push({
      id: "duel_dossier",
      label: g.file,
      icon: <RoleRevealIcons.Folder className="w-[18px] h-[18px]" />,
      desc: g.crossOffCandidatesBasedOnYourOpponent,
    });
  } else if (mode === "MANIAC_VS_OPERATIVE") {
    if (isRed) {
      tiles.push({
        id: "target_kill",
        label: g.eliminate,
        icon: <RoleRevealIcons.Target className="w-[18px] h-[18px]" />,
        desc: g.eliminateTheCurrentTargetInTheOrder,
      });
      tiles.push({
        id: "shift",
        label: g.maneuverLabel,
        icon: <RoleRevealIcons.Shift className="w-[18px] h-[18px]" />,
        desc: g.shiftARowOrColumnBy1,
      });
      tiles.push({
        id: "escape",
        label: g.disguiseLabel,
        icon: <RoleRevealIcons.Eye className="w-[18px] h-[18px]" />,
        desc: g.drawACardAndChangeYourSecret,
      });
    } else {
      tiles.push({
        id: "accuse",
        label: g.arrestLabel,
        icon: <RoleRevealIcons.Shield className="w-[18px] h-[18px]" />,
        desc: g.accuseANeighborIfItSThe,
      });
      tiles.push({
        id: "shift",
        label: g.maneuverLabel,
        icon: <RoleRevealIcons.Shift className="w-[18px] h-[18px]" />,
        desc: g.shiftARowOrColumnBy1,
      });
      tiles.push({
        id: "alibi",
        label: g.alibiCheck,
        icon: <RoleRevealIcons.Folder className="w-[18px] h-[18px]" />,
        desc: g.playEvidenceFromYourHandOntoThe,
      });
    }
  } else if (mode === "THIEF_HUNT") {
    if (isRed) {
      tiles.push({
        id: "steal",
        label: g.steal,
        icon: <RoleRevealIcons.Coins className="w-[18px] h-[18px]" />,
        desc: g.stealFromASafeInYourCell,
      });
      tiles.push({
        id: "shift",
        label: g.maneuverLabel,
        icon: <RoleRevealIcons.Shift className="w-[18px] h-[18px]" />,
        desc: g.shiftARowOrColumnBy1,
      });
      tiles.push({
        id: "disguise_thief",
        label: g.disguiseLabel,
        icon: <RoleRevealIcons.Eye className="w-[18px] h-[18px]" />,
        desc: g.drawACardAndChangeYourSecret,
      });
    } else {
      tiles.push({
        id: "accuse_thief",
        label: g.arrestLabel,
        icon: <RoleRevealIcons.Shield className="w-[18px] h-[18px]" />,
        desc: g.accuseANeighborOfYourSecretIdentity,
      });
      tiles.push({
        id: "shift",
        label: g.maneuverLabel,
        icon: <RoleRevealIcons.Shift className="w-[18px] h-[18px]" />,
        desc: g.shiftARowOrColumnBy1,
      });
      tiles.push({
        id: "patrol",
        label: g.callPatrol,
        icon: <RoleRevealIcons.Badge className="w-[18px] h-[18px]" />,
        desc: g.replaceAVisibleOfficerWithACard,
      });
    }
  } else if (mode === "SECRET_SERVICE") {
    tiles.push({
      id: "capture_spy",
      label: g.expose,
      icon: <RoleRevealIcons.Target className="w-[18px] h-[18px]" />,
      desc: g.revealANearbySuspectTakeIntelIf,
    });
    tiles.push({
      id: "shift",
      label: g.maneuverLabel,
      icon: <RoleRevealIcons.Shift className="w-[18px] h-[18px]" />,
      desc: g.shiftARowOrColumnBy1,
    });
    tiles.push({
      id: "interrogate_spy",
      label: g.witnessInterview,
      icon: <RoleRevealIcons.Radar className="w-[18px] h-[18px]" />,
      desc: g.findOutIfYourOpponentSSecret,
    });
  }

  const firstTileId = tiles[0]?.id ?? null;
  const [activeTabId, setActiveTabId] = useState<string | null>(firstTileId);

  useEffect(() => {
    setActiveTabId(firstTileId);
  }, [firstTileId, mode, role]);

  const selectedTile =
    tiles.find((t) => t.id === activeTabId) ?? tiles[0] ?? null;

  if (tiles.length === 0) return null;

  const activeBorderClass = isRed ? "border-rose-500" : "border-blue-500";
  const activeIconClass = isRed ? "text-rose-300" : "text-blue-300";

  return (
    <div className="w-full flex flex-col text-left">
      <div
        role="tablist"
        aria-label={g.availableActions}
        className="grid grid-cols-3 gap-1.5 border-b border-white/[0.08] w-full"
      >
        {tiles.map((t) => {
          const isCurrent = selectedTile?.id === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              onClick={() => setActiveTabId(t.id)}
              className={`group flex flex-col items-center md:items-start gap-1.5 px-1.5 pt-2 pb-2.5 md:px-2 md:pb-3 -mb-px border-b-2 text-center md:text-left cursor-pointer touch-manipulation transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 ${
                isRed
                  ? "focus-visible:ring-rose-400/80"
                  : "focus-visible:ring-blue-400/80"
              } ${
                isCurrent
                  ? `${activeBorderClass} text-white`
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span
                className={`transition-colors duration-150 motion-reduce:transition-none ${
                  isCurrent
                    ? activeIconClass
                    : "text-zinc-500 group-hover:text-zinc-300"
                }`}
              >
                {t.icon}
              </span>
              <span className="font-display font-semibold text-xs sm:text-[13px] md:text-sm uppercase tracking-wide leading-tight break-words">
                {t.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Стабильная по высоте зона описания выбранного действия */}
      <div
        role="tabpanel"
        className="pt-3 pb-1 min-h-[76px] sm:min-h-[80px] md:min-h-[88px] text-[13px] sm:text-sm text-zinc-300 leading-relaxed"
      >
        {selectedTile && (
          <p>
            <strong className="text-white font-semibold">
              {selectedTile.label}:
            </strong>{" "}
            {selectedTile.desc}
          </p>
        )}
      </div>
    </div>
  );
};
