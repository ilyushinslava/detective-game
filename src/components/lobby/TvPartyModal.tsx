import { useTranslation } from "../../i18n/context";
import React from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";

export interface TvPartyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartTvParty?: (role?: "TV_DISPLAY" | "CONTROLLER") => void;
}

export const TvPartyModal: React.FC<TvPartyModalProps> = ({
  isOpen,
  onClose,
  onStartTvParty,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-md"
      className="p-6 text-left"
    >
      <div className="flex justify-between items-center mb-5 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(225,29,72,0.8)]" />
          <h3 className="text-xs font-black text-zinc-100 uppercase tracking-widest">
            {g.tvPartyDeviceRole}
          </h3>
        </div>
        <Button
          variant="ghost"
          onClick={onClose}
          aria-label={g.close}
          className="!h-11 !w-11 !min-h-[44px] !min-w-[44px] !p-0 text-zinc-400 hover:text-white"
          title={g.close}
        >
          ✕
        </Button>
      </div>

      <p className="text-[11px] text-zinc-400 mb-4 leading-relaxed">
        {g.chooseHowToUseThisDevice}
      </p>

      <div className="space-y-3 mb-5">
        <button
          type="button"
          onClick={() => {
            onClose();
            if (onStartTvParty) {
              onStartTvParty("TV_DISPLAY");
            } else {
              const code = Math.floor(10000 + Math.random() * 90000).toString();
              window.location.href = `${window.location.pathname}?clientType=TV_DISPLAY&room=${code}`;
            }
          }}
          className="w-full neo-dossier-folder neo-dossier-folder--threat hover:border-rose-500/75 transition-[transform,border-color] text-left group cursor-pointer touch-manipulation active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70"
        >
          <span className="neo-dossier-folder-spine" />
          <div className="flex-1 p-4 flex items-center gap-3.5 min-w-0">
            <div
              className="relative w-12 h-12 rounded-xl bg-rose-950/40 border border-rose-500/30 group-hover:border-rose-500/60 flex items-center justify-center text-rose-500 shrink-0 shadow-inner group-hover:scale-105 transition-transform"
              style={{ ["--neo-vf-color" as string]: "var(--neo-viewfinder-threat)" }}
            >
              <span className="neo-vf-corner neo-vf-tl" />
              <span className="neo-vf-corner neo-vf-tr" />
              <span className="neo-vf-corner neo-vf-bl" />
              <span className="neo-vf-corner neo-vf-br" />
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                <rect x="2" y="7" width="20" height="15" rx="2" ry="2" />
                <polyline points="17 2 12 7 7 2" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-black uppercase tracking-wider text-zinc-100 group-hover:text-rose-400 transition-colors">
                {g.tvScreen}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                {g.shared55BoardForTheHost}
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            if (onStartTvParty) {
              onStartTvParty("CONTROLLER");
            } else {
              window.location.href = `${window.location.pathname}?clientType=CONTROLLER`;
            }
          }}
          className="w-full neo-dossier-folder neo-dossier-folder--law hover:border-blue-500/75 transition-[transform,border-color] text-left group cursor-pointer touch-manipulation active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
        >
          <span className="neo-dossier-folder-spine" />
          <div className="flex-1 p-4 flex items-center gap-3.5 min-w-0">
            <div className="relative w-12 h-12 rounded-xl bg-blue-950/40 border border-blue-500/30 group-hover:border-blue-500/60 flex items-center justify-center text-blue-400 shrink-0 shadow-inner group-hover:scale-105 transition-transform">
              <span className="neo-vf-corner neo-vf-tl" />
              <span className="neo-vf-corner neo-vf-tr" />
              <span className="neo-vf-corner neo-vf-bl" />
              <span className="neo-vf-corner neo-vf-br" />
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
                <line x1="12" y1="18" x2="12.01" y2="18" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-black uppercase tracking-wider text-zinc-100 group-hover:text-blue-400 transition-colors">
                {g.connectToTvRemote}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                {g.scanTheQrCodeOrEnterThe}
              </div>
            </div>
          </div>
        </button>
      </div>

      <div className="neo-dossier-perforation pt-4">
        <Button
          variant="secondary"
          fullWidth
          onClick={onClose}
          className="h-11 text-xs font-bold uppercase tracking-wider text-zinc-300"
        >
          {g.cancel}
        </Button>
      </div>
    </Modal>
  );
};
