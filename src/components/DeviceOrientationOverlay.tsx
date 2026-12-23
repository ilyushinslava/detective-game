import { useTranslation } from "../i18n/context";
import React from 'react';

export const DeviceOrientationOverlay: React.FC = () => {
  const { t: { gameplay: g } } = useTranslation();
  return (
    <div className="fixed inset-0 z-curtain hidden [@media(hover:none)_and_(pointer:coarse)]:max-md:landscape:flex flex-col items-center justify-center bg-background-main/95 text-center p-6 select-none">
      <div className="neo-modal-dossier rounded-2xl p-6 max-w-xs w-full flex flex-col items-center">
        <div className="neo-modal-spine" />
        <div className="relative w-16 h-16 rounded-2xl bg-background-surface border border-blue-500/35 flex items-center justify-center text-blue-300 mb-4 shadow-lg">
          <span className="neo-vf-corner neo-vf-tl" />
          <span className="neo-vf-corner neo-vf-tr" />
          <span className="neo-vf-corner neo-vf-bl" />
          <span className="neo-vf-corner neo-vf-br" />
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-8 h-8">
            <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
            <path d="M12 18h.01" />
          </svg>
        </div>
        <h2 className="text-sm font-black uppercase tracking-widest text-zinc-100 mb-2">
          {g.portraitModeRequired}
        </h2>
        <p className="text-xs font-medium tracking-normal text-zinc-300 leading-relaxed uppercase">
          {g.turnYourDeviceUprightToContinueThe}
        </p>
      </div>
    </div>
  );
};
