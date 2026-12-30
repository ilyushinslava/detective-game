import { BugReportContext } from "./BugReportContext";
import { buildBugReportText, copyTextToClipboard } from "../utils/bugReport";
import { useTranslation } from "../i18n/context";
import React from "react";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";

export interface PauseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResume: () => void;
  onOpenRules?: () => void;
  onRemindRole?: () => void;
  onLeaveGame: () => void;
  onOpenDevPanel?: () => void;
  isSfxEnabled?: boolean;
  isMusicEnabled?: boolean;
  isAmbientEnabled?: boolean;
  isHapticsEnabled?: boolean;
  onToggleSfx?: () => void;
  onToggleMusic?: () => void;
  onToggleAmbient?: () => void;
  onToggleHaptics?: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  isOpen,
  onClose,
  onResume,
  onOpenRules,
  onRemindRole,
  onLeaveGame,
  onOpenDevPanel,
  isSfxEnabled = true,
  isMusicEnabled = true,
  isHapticsEnabled = true,
  onToggleSfx,
  onToggleMusic,
  onToggleHaptics,
}) => {
  const { t: { gameplay: g, settings } } = useTranslation();
  const report = React.useContext(BugReportContext);
  const [copied, setCopied] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (copied === null) return;
    if (!isOpen) {
      setCopied(null);
      return;
    }
    const timer = window.setTimeout(() => setCopied(null), 2500);
    return () => window.clearTimeout(timer);
  }, [copied, isOpen]);
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={g.pause}
      maxWidth="max-w-sm"
      scrollable
    >
      <div className="flex flex-col gap-2.5 sm:gap-3 w-full py-0.5">
        <Button
          variant="primary"
          fullWidth
          onClick={onResume}
          className="shrink-0 min-h-[44px] h-11 sm:h-12 uppercase tracking-wider font-black text-xs"
        >
          {g.resume}
        </Button>

        {onRemindRole && (
          <Button
            variant="secondary"
            fullWidth
            onClick={() => {
              onClose();
              onRemindRole();
            }}
            className="shrink-0 min-h-[44px] h-11 sm:h-12 uppercase tracking-wider font-black text-xs"
          >
            {g.showMyRole}
          </Button>
        )}

        {onOpenRules && (
          <Button
            variant="secondary"
            fullWidth
            onClick={onOpenRules}
            className="shrink-0 min-h-[44px] h-11 sm:h-12 uppercase tracking-wider font-black text-xs"
          >
            {g.rulebook}
          </Button>
        )}

        {import.meta.env.DEV && onOpenDevPanel && (
          <Button
            variant="ghost"
            fullWidth
            onClick={() => {
              onClose();
              onOpenDevPanel();
            }}
            className="shrink-0 min-h-[44px] h-11 sm:h-12 border border-zinc-700/60 font-mono text-xs uppercase tracking-wider"
          >
            {g.developerPanelDev}
          </Button>
        )}

        <Button
          variant="danger"
          fullWidth
          onClick={onLeaveGame}
          className="shrink-0 min-h-[44px] h-11 sm:h-12 uppercase tracking-wider font-black text-xs"
        >
          {g.leaveGame}
        </Button>

        <button
          type="button"
          className="neo-control min-h-[44px] shrink-0 text-xs font-semibold text-zinc-300 hover:text-white"
          aria-live="polite"
          onClick={async () => setCopied(await copyTextToClipboard(buildBugReportText(report)))}
        >
          {copied === null ? settings.copyBugReport : copied ? settings.reportBugCopied : settings.copyBugFailed}
        </button>

        {(onToggleSfx || onToggleMusic || onToggleHaptics) && (
          <div className="neo-dossier-perforation shrink-0 w-full pt-3 mt-1 flex flex-col gap-2.5">
            <span className="text-[11px] font-black text-zinc-400 uppercase tracking-widest text-center">
              {g.connectionSettings}
            </span>

            <div className="flex flex-col gap-2.5">
              {onToggleSfx && (
                <div className="neo-dossier-folder shrink-0 items-center justify-between px-3 py-2.5 gap-3">
                  <div className="flex flex-col text-left min-w-0">
                    <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">
                      {g.soundSfx}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-mono mt-0.5">
                      {g.gameSoundEffects}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isSfxEnabled}
                    aria-label={g.soundSfx}
                    onClick={onToggleSfx}
                    className="min-w-[48px] min-h-[44px] shrink-0 flex items-center justify-center cursor-pointer touch-manipulation"
                  >
                    <span
                      className={`w-12 h-6 rounded-full px-1 flex items-center transition-colors duration-200 ${
                        isSfxEnabled
                          ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                          : "bg-background-main/90 border border-white/15"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                          isSfxEnabled
                            ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                            : "translate-x-0 bg-zinc-500"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              )}

              {onToggleMusic && (
                <div className="neo-dossier-folder shrink-0 items-center justify-between px-3 py-2.5 gap-3">
                  <div className="flex flex-col text-left min-w-0">
                    <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">
                      {g.music}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-mono mt-0.5">
                      {g.backgroundMusic}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isMusicEnabled}
                    aria-label={g.music}
                    onClick={onToggleMusic}
                    className="min-w-[48px] min-h-[44px] shrink-0 flex items-center justify-center cursor-pointer touch-manipulation"
                  >
                    <span
                      className={`w-12 h-6 rounded-full px-1 flex items-center transition-colors duration-200 ${
                        isMusicEnabled
                          ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                          : "bg-background-main/90 border border-white/15"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                          isMusicEnabled
                            ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                            : "translate-x-0 bg-zinc-500"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              )}

              {onToggleHaptics && (
                <div className="neo-dossier-folder shrink-0 items-center justify-between px-3 py-2.5 gap-3">
                  <div className="flex flex-col text-left min-w-0">
                    <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">
                      {g.vibration}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-mono mt-0.5">
                      {g.hapticFeedback}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isHapticsEnabled}
                    aria-label={g.vibration}
                    onClick={onToggleHaptics}
                    className="min-w-[48px] min-h-[44px] shrink-0 flex items-center justify-center cursor-pointer touch-manipulation"
                  >
                    <span
                      className={`w-12 h-6 rounded-full px-1 flex items-center transition-colors duration-200 ${
                        isHapticsEnabled
                          ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                          : "bg-background-main/90 border border-white/15"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                          isHapticsEnabled
                            ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                            : "translate-x-0 bg-zinc-500"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
