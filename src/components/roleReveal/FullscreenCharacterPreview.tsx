import React from "react";
import { motion, AnimatePresence } from "framer-motion";

export interface FullscreenCharacterPreviewProps {
  character: { id: string; name: string; url: string } | null;
  onClose: () => void;
}

export const FullscreenCharacterPreview: React.FC<FullscreenCharacterPreviewProps> = ({
  character,
  onClose,
}) => {
  return (
    <AnimatePresence>
      {character && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-popover bg-black/95 backdrop-blur-xl flex flex-col items-center justify-center p-4 select-none cursor-pointer"
          onClick={onClose}
        >
          <motion.button
            type="button"
            aria-label="Закрыть"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute top-6 right-6 min-w-[44px] min-h-[44px] neo-card-interactive border border-white/20 rounded-xl flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer z-10"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-5 h-5" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </motion.button>
          <motion.div
            layoutId={`role-card-${character.id}`}
            transition={{ type: "spring", stiffness: 280, damping: 28, mass: 0.8 }}
            style={{ "--neo-vf-color": "var(--neo-viewfinder-law)" } as React.CSSProperties}
            className="relative w-full max-w-sm aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 shadow-[0_0_50px_rgba(0,0,0,0.9)] bg-background-main"
            onClick={onClose}
          >
            <span className="neo-vf-corner neo-vf-tl" />
            <span className="neo-vf-corner neo-vf-tr" />
            <span className="neo-vf-corner neo-vf-bl" />
            <span className="neo-vf-corner neo-vf-br" />
            <motion.img
              layoutId={`role-img-${character.id}`}
              transition={{ type: "spring", stiffness: 280, damping: 28, mass: 0.8 }}
              src={character.url}
              alt={character.name}
              className="w-full h-full object-cover grayscale contrast-125"
            />
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.25, delay: 0.1 }}
              className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-background-main via-background-main/85 to-transparent p-6 pt-20 flex flex-col items-center text-center"
            >
              <span className="text-xs font-mono text-zinc-300 mb-2">
                #{character.id.replace("c", "").padStart(2, "0")}
              </span>
              <h2 className="text-3xl font-display font-bold text-zinc-100 uppercase tracking-wider leading-tight">
                {character.name}
              </h2>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
