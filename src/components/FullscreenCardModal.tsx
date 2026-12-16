import React from "react";

interface FullscreenCardModalProps {
  card: { id: string; name: string; url: string } | null;
  onClose: () => void;
}

export const FullscreenCardModal: React.FC<FullscreenCardModalProps> = ({ card, onClose }) => {
  if (!card) return null;

  return (
    <div
      className="fixed inset-0 z-popover bg-neo-scrim/95 backdrop-blur-xl flex flex-col items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <button
        type="button"
        aria-label="Закрыть"
        onClick={onClose}
        className="absolute top-[max(1.5rem,env(safe-area-inset-top))] right-[max(1.5rem,env(safe-area-inset-right))] w-11 h-11 min-w-[44px] min-h-[44px] bg-background-surface/90 border border-white/15 rounded-full flex items-center justify-center text-zinc-400 hover:text-white transition cursor-pointer z-10 touch-manipulation"
      >
        ✕
      </button>
      <div
        className="relative w-full max-w-sm aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 bg-background-main shadow-[0_0_50px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="neo-vf-corner neo-vf-tl" />
        <span className="neo-vf-corner neo-vf-tr" />
        <span className="neo-vf-corner neo-vf-bl" />
        <span className="neo-vf-corner neo-vf-br" />
        <img
          src={card.url}
          alt={card.name}
          className="w-full h-full object-cover grayscale contrast-125"
        />
        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-zinc-950 via-zinc-950/80 to-transparent p-6 pt-20 flex flex-col items-center text-center">
          <span className="text-xs font-mono text-zinc-400 mb-2">
            #{card.id.replace("c", "").padStart(2, "0")}
          </span>
          <h2 className="text-3xl font-black text-zinc-100 uppercase tracking-wider leading-tight">
            {card.name}
          </h2>
        </div>
      </div>
    </div>
  );
};
