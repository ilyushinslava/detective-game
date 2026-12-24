import { useTranslation } from "../../i18n/context";
import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { TURN_GRACE_PERIOD_SECONDS } from '../../constants/gameRules';
import { partyService } from '../../utils/partyPeer';
import { triggerHaptic } from '../../utils/haptics';
import type { SuspenseClimaxState } from '../../utils/tvDramaturgy';
import { ControllerIcons as Icons } from './controllerIcons';

function ReconnectCountdown({ seconds }: { seconds: number }) {
  const { t: { gameplay: g } } = useTranslation();
  const [graceSecondsLeft, setGraceSecondsLeft] = useState(seconds);

  useEffect(() => {
    const interval = setInterval(() => {
      setGraceSecondsLeft(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <div className="text-4xl font-mono font-black tabular-nums text-white tracking-widest mb-2">
        00:{graceSecondsLeft.toString().padStart(2, '0')}
      </div>

      <h3 className="font-display text-base font-black uppercase tracking-wider text-zinc-100 mb-2">
        {g.waitingForPlayerToReturn}
      </h3>

      <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden my-3">
        <div
          className="h-full bg-blue-500 transition-[width] duration-1000 ease-linear rounded-full"
          style={{ width: `${Math.min(100, Math.max(0, (graceSecondsLeft / 60) * 100))}%` }}
        />
      </div>
    </>
  );
}

interface ConnectionLossOverlayProps {
  activeLocalDisconnected: boolean;
  activeReconnectAttempt: number;
  onForceReconnect?: () => void;
  onExit?: () => void;
  onLeaveLobby?: () => void;
}

export const ConnectionLossOverlay: React.FC<ConnectionLossOverlayProps> = ({
  activeLocalDisconnected,
  activeReconnectAttempt,
  onForceReconnect,
  onExit,
  onLeaveLobby,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
  <AnimatePresence>
    {activeLocalDisconnected && (
      <motion.div
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -12 }}
        transition={{ duration: 0.18 }}
        role="status"
        aria-live="assertive"
        className="fixed inset-x-3 top-[calc(max(0.5rem,env(safe-area-inset-top))+4rem)] z-toast pointer-events-none flex justify-center select-none font-sans"
        data-testid="connection-loss-overlay"
      >
        <div className="pointer-events-auto w-full max-w-sm neo-card rounded-neo-panel border border-rose-500/45 bg-background-panel/95 px-3 py-2.5 text-left shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0"
              />
              <span className="font-display text-xs font-bold uppercase tracking-wider text-zinc-100 leading-tight break-words">
                {g.reconnecting}
              </span>
            </div>
            <span className="text-[11px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-neo-badge bg-rose-950/85 border border-rose-500/45 text-rose-200 shrink-0">
              {g.connectionLost}
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-300 leading-snug">
            <span className="break-words">
              {activeReconnectAttempt > 0
                ? g.restoringSignal(activeReconnectAttempt)
                : g.findingServer}
            </span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                if (onForceReconnect) {
                  onForceReconnect();
                } else {
                  partyService.ensureConnection();
                }
              }}
              className="min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-neo-control neo-btn neo-button-primary text-xs font-display font-bold uppercase tracking-wider text-zinc-100 hover:text-white touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
            >
              {g.retry}
            </button>

            <button
              type="button"
              data-testid="connection-loss-cancel-btn"
              onClick={() => {
                triggerHaptic('medium');
                partyService.disconnect();
                if (typeof window !== 'undefined') {
                  const url = new URL(window.location.href);
                  url.search = '';
                  window.history.replaceState({}, '', url.pathname);
                }
                if (onExit) {
                  onExit();
                } else if (onLeaveLobby) {
                  onLeaveLobby();
                }
              }}
              className="min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-neo-control neo-btn neo-button-danger text-rose-100 text-xs font-display font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/80"
            >
              <Icons.Close className="w-3.5 h-3.5 shrink-0" />
              <span>{g.menuLabel}</span>
            </button>
          </div>
        </div>
      </motion.div>
    )}
  </AnimatePresence>
);
};

interface OpponentReconnectingBannerProps {
  activeDisconnectedOpponent: { graceTimeoutSec: number } | null;
  onExit?: () => void;
  onLeaveLobby?: () => void;
}

export const OpponentReconnectingBanner: React.FC<OpponentReconnectingBannerProps> = ({
  activeDisconnectedOpponent,
  onExit,
  onLeaveLobby,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
  <AnimatePresence>
    {activeDisconnectedOpponent && (
      <motion.div
        role="alertdialog"
        aria-modal="true"
        aria-label={g.waitingForPlayerToReturnLabel}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-popover flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] bg-neo-scrim/90 sm:bg-neo-scrim/80 sm:backdrop-blur-md select-none font-sans"
        data-testid="opponent-reconnecting-banner"
      >
        <div className="w-full max-w-sm max-h-full overflow-y-auto custom-scrollbar neo-card rounded-neo-panel-large p-6 text-center flex flex-col items-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-950/80 border border-blue-500/40 text-xs font-mono uppercase tracking-wider text-blue-300 font-bold mb-4">
            <span>{g.connectionInterruptedTimerPaused}</span>
          </div>

          <ReconnectCountdown
            key={activeDisconnectedOpponent.graceTimeoutSec}
            seconds={activeDisconnectedOpponent.graceTimeoutSec || TURN_GRACE_PERIOD_SECONDS}
          />

          <p className="text-xs text-zinc-400 leading-relaxed mt-2 mb-1">
            {g.playerTemporarilyOfflineMatchPaused}
          </p>
          <p className="text-[11px] text-zinc-500 leading-relaxed font-mono">
            {g.ifThePlayerDoesnTReturnWithin}
          </p>

          <div className="w-full neo-dossier-perforation pt-4 mt-4">
            <button
              type="button"
              data-testid="opponent-reconnecting-exit-btn"
              onClick={() => {
                triggerHaptic('medium');
                partyService.disconnect();
                if (onExit) {
                  onExit();
                } else if (onLeaveLobby) {
                  onLeaveLobby();
                }
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-neo-control neo-btn neo-button-danger text-rose-100 text-xs font-display font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/80"
            >
              <Icons.Close className="w-3.5 h-3.5 shrink-0" />
              <span>{g.returnToMenu}</span>
            </button>
          </div>
        </div>
      </motion.div>
    )}
  </AnimatePresence>
);
};

interface ControllerTvLobbyViewProps {
  onLeaveLobby?: () => void;
  onExit?: () => void;
}

export const ControllerTvLobbyView: React.FC<ControllerTvLobbyViewProps> = ({
  onLeaveLobby,
  onExit,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
  <div
    className="flex h-[100dvh] w-full max-w-full flex-col items-center justify-between bg-background-controller p-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-zinc-100 select-none font-sans overflow-y-auto overflow-x-hidden relative overscroll-none touch-manipulation touch-pan-y"
    style={{ overscrollBehavior: 'none', touchAction: 'manipulation' }}
  >
    <div aria-hidden="true" className="absolute inset-0 neo-controller-atmosphere pointer-events-none" />

    <div className="w-full flex justify-between items-center border-b border-white/10 pb-3 relative z-10">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(37,99,235,0.8)]" />
        <span className="text-xs font-display uppercase tracking-widest text-zinc-300 font-bold">{g.connectedToTv}</span>
      </div>
    </div>

    <div className="my-auto flex flex-col items-center max-w-sm w-full space-y-5 relative z-10">
      <div className="relative w-24 h-24 rounded-3xl border border-white/10 bg-zinc-950/70 flex items-center justify-center shadow-2xl text-blue-400">
        <Icons.Radar />
      </div>
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wider text-white">
          {g.inLobby}
        </h2>
        <p className="text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
          {g.waitForTheGameToStartOn}
        </p>
      </div>
    </div>

    <div className="w-full max-w-sm relative z-10 space-y-2">
      <button
        onClick={() => {
          triggerHaptic('medium');
          if (onLeaveLobby) {
            onLeaveLobby();
          } else if (onExit) {
            onExit();
          }
        }}
        className="w-full min-h-[48px] rounded-neo-control neo-btn neo-button-danger text-rose-100 font-display text-xs font-bold uppercase tracking-wider flex items-center justify-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/80"
      >
        {g.leaveLobby}
      </button>
    </div>
  </div>
);
};

interface ControllerSuspenseClimaxViewProps {
  activeSuspenseClimax: SuspenseClimaxState;
}

export const ControllerSuspenseClimaxView: React.FC<ControllerSuspenseClimaxViewProps> = ({
  activeSuspenseClimax,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const isThreat = activeSuspenseClimax.tone === 'threat';
  return (
    <div
      data-testid="controller-suspense-climax"
      className="flex h-[100dvh] w-full max-w-full flex-col items-center justify-center bg-background-controller p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-zinc-100 select-none font-sans overflow-hidden relative"
    >
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none ${
          isThreat ? 'neo-controller-atmosphere-threat' : 'neo-controller-atmosphere-law'
        }`}
      />
      <motion.div
        aria-hidden="true"
        initial={{ scale: 0.82, opacity: 0.25 }}
        animate={{ scale: [0.85, 1.15, 0.9], opacity: [0.25, 0.65, 0.25] }}
        transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
        className={`pointer-events-none absolute w-56 h-56 rounded-full border-2 ${
          isThreat
            ? 'border-rose-500/45 shadow-[0_0_48px_rgba(225,29,72,0.3)]'
            : 'border-blue-500/45 shadow-[0_0_48px_rgba(37,99,235,0.3)]'
        }`}
      />
      <motion.div
        initial={{ opacity: 0, scale: 1.35, rotate: -10 }}
        animate={{ opacity: 1, scale: 1, rotate: -4 }}
        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
        className="relative z-10 flex flex-col items-center text-center gap-4 max-w-xs w-full"
      >
        <span className="text-xs font-mono uppercase tracking-[0.25em] text-zinc-300 font-bold">
          {g.confirmFile}
        </span>
        <div
          className={`neo-stamp-band neo-stamp-band--large relative w-full ${
            isThreat ? 'neo-stamp-band--dead' : 'neo-stamp-band--alibi'
          }`}
        >
          <span className="neo-stamp-band-text">{activeSuspenseClimax.stampText}</span>
        </div>
        {activeSuspenseClimax.targetName && (
          <span className="font-display text-lg font-black uppercase tracking-wider text-white whitespace-normal break-words">
            {activeSuspenseClimax.targetName}
          </span>
        )}
      </motion.div>
    </div>
  );
};
