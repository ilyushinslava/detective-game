import { useTranslation } from "../i18n/context";
import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { NEO_MODAL_DURATION, NEO_MODAL_EASE } from "./ui/Modal";

interface FullscreenCardModalProps {
  card: { id: string; name: string; url: string } | null;
  onClose: () => void;
}

export const FullscreenCardModal: React.FC<FullscreenCardModalProps> = ({ card, onClose }) => {
  const { t: { gameplay: g } } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const modalTransition = {
    duration: shouldReduceMotion ? 0 : NEO_MODAL_DURATION,
    ease: NEO_MODAL_EASE,
  };

  useEffect(() => {
    if (!card) return;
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
  }, [card, onClose]);

  useEffect(() => {
    if (card) return;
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
  }, [card]);

  const content = (
    <AnimatePresence>
      {card && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={card.name}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={modalTransition}
          className="fixed inset-0 top-0 left-0 w-full h-[100dvh] overflow-hidden z-popover bg-neo-scrim/95 sm:backdrop-blur-md flex flex-col items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] select-none touch-none overscroll-contain"
          onClick={onClose}
        >
          <button
            type="button"
            aria-label={g.close}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="absolute top-[max(1.5rem,env(safe-area-inset-top))] right-[max(1.5rem,env(safe-area-inset-right))] w-11 h-11 min-w-[44px] min-h-[44px] bg-background-surface/90 border border-white/15 rounded-full flex items-center justify-center text-zinc-400 hover:text-white transition-colors duration-200 cursor-pointer z-10 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            ✕
          </button>
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            transition={modalTransition}
            className="relative max-h-[calc(100dvh-3rem)] max-w-sm w-auto aspect-[3/4] rounded-neo-panel overflow-hidden border border-white/15 bg-background-main shadow-[0_0_50px_rgba(0,0,0,0.85)] will-change-[transform,opacity]"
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
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
};
