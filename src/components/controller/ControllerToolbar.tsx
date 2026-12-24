import React from "react";
import { useTranslation } from "../../i18n/context";
import { hapticImpactLight, hapticImpactMedium } from "../../utils/haptics";
import { Icons as UiIcons } from "../ui/Icons";
import { ControllerIcons } from "./controllerIcons";

export interface ControllerToolbarProps {
  isLocalSfxEnabled?: boolean;
  onToggleLocalSfx?: () => void;
  onOpenRules?: () => void;
  onOpenNotebook: () => void;
  isHost?: boolean;
  onOpenTvRemote?: () => void;
  onExit?: () => void;
  showNotebookLabelOnXs?: boolean;
}

export const ControllerToolbar: React.FC<ControllerToolbarProps> = ({
  isLocalSfxEnabled,
  onToggleLocalSfx,
  onOpenRules,
  onOpenNotebook,
  isHost,
  onOpenTvRemote,
  onExit,
  showNotebookLabelOnXs = false,
}) => {
  const {
    t: { gameplay: g },
  } = useTranslation();

  return (
    <div className="flex items-center justify-end gap-1.5 shrink-0">
      {onToggleLocalSfx && (
        <button
          type="button"
          onClick={onToggleLocalSfx}
          aria-pressed={Boolean(isLocalSfxEnabled)}
          aria-label={isLocalSfxEnabled ? g.controllerSoundOn : g.controllerSoundOff}
          title={isLocalSfxEnabled ? g.controllerSoundOn : g.controllerSoundOff}
          className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control neo-btn flex items-center justify-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
            isLocalSfxEnabled
              ? "neo-button-law text-blue-100"
              : "neo-button-secondary text-zinc-400 hover:text-zinc-200"
          }`}
        >
          {isLocalSfxEnabled ? (
            <UiIcons.VolumeOn className="w-4 h-4" />
          ) : (
            <UiIcons.VolumeOff className="w-4 h-4" />
          )}
        </button>
      )}

      {onOpenRules && (
        <button
          type="button"
          onClick={() => {
            hapticImpactLight();
            onOpenRules();
          }}
          aria-label={g.rulesAndRoles}
          title={g.rulesAndRoles}
          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control neo-btn neo-button-secondary text-zinc-100 flex items-center justify-center font-display font-bold text-base touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
        >
          ?
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          hapticImpactLight();
          onOpenNotebook();
        }}
        aria-label={g.notebook}
        title={g.notebook}
        className="h-11 min-w-[44px] min-h-[44px] rounded-neo-control justify-center px-2 sm:px-3 neo-btn neo-button-secondary text-[11px] sm:text-xs font-sans font-bold uppercase tracking-wider text-zinc-100 flex items-center gap-1.5 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
      >
        <ControllerIcons.Notebook />
        <span className={showNotebookLabelOnXs ? "inline" : "hidden sm:inline"}>
          {g.notebookCaps}
        </span>
      </button>

      {isHost && onOpenTvRemote && (
        <button
          type="button"
          data-testid="host-tv-remote-btn"
          onClick={() => {
            hapticImpactMedium();
            onOpenTvRemote();
          }}
          aria-label={g.hostTvRemote}
          title={g.hostTvRemote}
          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control neo-btn neo-button-law text-blue-100 flex items-center justify-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
        >
          <UiIcons.Tv className="w-4 h-4" />
        </button>
      )}

      {onExit && !isHost && (
        <button
          type="button"
          onClick={() => {
            hapticImpactLight();
            onExit();
          }}
          className="h-11 min-w-[44px] min-h-[44px] px-2.5 text-xs font-sans font-bold uppercase tracking-wider text-zinc-300 hover:text-white transition-colors cursor-pointer flex items-center justify-center rounded-neo-control hover:bg-zinc-900/60 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
        >
          {g.exit}
        </button>
      )}
    </div>
  );
};
