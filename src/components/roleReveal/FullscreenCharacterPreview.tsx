import { useTranslation } from "../../i18n/context";
import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { NEO_MODAL_DURATION, NEO_MODAL_EASE } from "../ui/Modal";

export interface FullscreenCharacterPreviewProps {
  character: { id: string; name: string; url: string } | null;
  onClose: () => void;
}

export const FullscreenCharacterPreview: React.FC<FullscreenCharacterPreviewProps> = ({
  character,
  onClose,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const modalTransition = {
    duration: shouldReduceMotion ? 0 : NEO_MODAL_DURATION,
    ease: NEO_MODAL_EASE,
  };

  useEffect(() => {
    if (!character) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previousFocusRef.current && previousFocusRef.current.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [character, onClose]);

  useEffect(() => {
    if (character) return;
    if (typeof window === "undefined") return;
    const resetViewport = () => {
      if (import.meta.env.MODE !== "test") {
        window.scrollTo(0, 0);
      }
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    resetViewport();
    const raf = requestAnimationFrame(resetViewport);
    const timer = setTimeout(resetViewport, 160);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [character]);

  const content = (
    <AnimatePresence>
      {character && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={character.name}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={modalTransition}
          className="fixed inset-0 top-0 left-0 w-full h-[100dvh] overflow-hidden z-popover bg-neo-scrim/95 sm:backdrop-blur-md flex flex-col items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] select-none cursor-pointer touch-none overscroll-contain"
          onClick={onClose}
        >
          <motion.button
            type="button"
            aria-label={g.close}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            transition={modalTransition}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="absolute top-[max(1.25rem,env(safe-area-inset-top))] right-[max(1.25rem,env(safe-area-inset-right))] min-w-[44px] min-h-[44px] neo-card-interactive border border-white/20 rounded-xl flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer z-10 touch-manipulation"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-5 h-5" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </motion.button>
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            transition={modalTransition}
            style={{ "--neo-vf-color": "var(--neo-viewfinder-law)" } as React.CSSProperties}
            className="relative max-h-[calc(100dvh-3rem)] max-w-sm w-auto aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 shadow-[0_0_50px_rgba(0,0,0,0.9)] bg-background-main will-change-[transform,opacity]"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            <span className="neo-vf-corner neo-vf-tl" />
            <span className="neo-vf-corner neo-vf-tr" />
            <span className="neo-vf-corner neo-vf-bl" />
            <span className="neo-vf-corner neo-vf-br" />
            <img
              src={character.url}
              alt={character.name}
              className="w-full h-full object-cover object-top"
            />
            <div className="absolute bottom-0 inset-x-0 bg-[image:var(--neo-card-name-plate-bg)] border-t border-white/10 px-5 py-4 flex items-baseline justify-between gap-3">
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-white uppercase tracking-wider leading-tight">
                {character.name}
              </h2>
              <span className="text-xs font-mono font-semibold text-zinc-300 shrink-0">
                #{character.id.replace("c", "").padStart(2, "0")}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
};
