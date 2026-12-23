import { useTranslation } from "../i18n/context";
import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Modal, NEO_MODAL_DURATION, NEO_MODAL_EASE } from "./ui/Modal";
import { Button } from "./ui/Button";
import { Icons } from "./ui/Icons";

export interface IdentityRevealModalProps {
  badge: string;
  badgeColor?: "red" | "blue" | "amber";
  character: { id: string; name: string } | null;
  characterImage: string | null;
  isOpen: boolean;
  isPvpPassPhase: boolean;
  onConfirmPvpPass: () => void;
  onAcceptIdentity: () => void;
  onPreviewCard?: (card: { id: string; name: string; url: string }) => void;
  targetPlayerName?: string;
  title: string;
}

export const IdentityRevealModal: React.FC<IdentityRevealModalProps> = ({
  badge,
  badgeColor = "red",
  character,
  characterImage,
  isOpen,
  isPvpPassPhase,
  onConfirmPvpPass,
  onAcceptIdentity,
  targetPlayerName,
  title,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullscreen]);

  const isRed = badgeColor === "red";
  const accent = isRed ? "text-rose-400" : "text-blue-400";
  const accentBg = isRed
    ? "bg-rose-950/60 border-rose-500/60 shadow-[0_0_15px_rgba(244,63,94,0.25)]"
    : "bg-blue-950/60 border-blue-500/60 shadow-[0_0_15px_rgba(59,130,246,0.25)]";

  return (
    <>
      <AnimatePresence>
        {isFullscreen && character && characterImage && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={character.name}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: NEO_MODAL_DURATION, ease: NEO_MODAL_EASE }}
            className="fixed inset-0 h-[100dvh] z-popover bg-neo-scrim/95 sm:backdrop-blur-md flex flex-col items-center justify-center p-4 select-none cursor-pointer"
            onClick={() => setIsFullscreen(false)}
          >
            <motion.button
              type="button"
              aria-label={g.close}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: NEO_MODAL_DURATION, ease: NEO_MODAL_EASE }}
              onClick={() => setIsFullscreen(false)}
              className="absolute top-6 right-6 min-w-[44px] min-h-[44px] neo-card-interactive border border-white/20 rounded-xl flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer z-10"
            >
              <Icons.Close className="w-5 h-5 text-zinc-300" />
            </motion.button>

            <motion.div
              layoutId={`identity-card-${character.id}`}
              transition={{ type: "spring", stiffness: 280, damping: 28, mass: 0.8 }}
              style={{ "--neo-vf-color": isRed ? "var(--neo-viewfinder-threat)" : "var(--neo-viewfinder-law)" } as React.CSSProperties}
              className="relative max-h-[calc(100dvh-3rem)] max-w-sm w-auto aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 shadow-[0_0_50px_rgba(0,0,0,0.9)] bg-background-main"
              onClick={() => setIsFullscreen(false)}
            >
              <span className="neo-vf-corner neo-vf-tl" />
              <span className="neo-vf-corner neo-vf-tr" />
              <span className="neo-vf-corner neo-vf-bl" />
              <span className="neo-vf-corner neo-vf-br" />
              <motion.img
                layoutId={`identity-img-${character.id}`}
                transition={{ type: "spring", stiffness: 280, damping: 28, mass: 0.8 }}
                src={characterImage}
                alt={character.name}
                className="w-full h-full object-cover grayscale contrast-125"
              />
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ duration: NEO_MODAL_DURATION, ease: NEO_MODAL_EASE, delay: 0.08 }}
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

      <Modal
        isOpen={isOpen}
        variant={isRed ? "danger" : "center"}
        maxWidth="max-w-sm"
        className="items-center justify-between h-[min(520px,calc(100dvh-2rem))] overflow-hidden"
      >
        {isPvpPassPhase ? (
          <>
            <div className="relative z-10 w-full flex-1 min-h-0 flex flex-col items-center justify-start overflow-y-auto custom-scrollbar">
              <div className="my-auto w-full flex flex-col items-center">
              <div
                style={{ "--neo-vf-color": isRed ? "var(--neo-viewfinder-threat)" : "var(--neo-viewfinder-law)" } as React.CSSProperties}
                className={`relative w-16 h-16 rounded-xl ${accentBg} border flex items-center justify-center ${accent} mb-4 shrink-0`}
              >
                <span className="neo-vf-corner neo-vf-tl" />
                <span className="neo-vf-corner neo-vf-tr" />
                <span className="neo-vf-corner neo-vf-bl" />
                <span className="neo-vf-corner neo-vf-br" />
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-8 h-8">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
                </svg>
              </div>
              <div
                className={`neo-clearance-tag ${
                  isRed ? "neo-clearance-tag--threat" : "neo-clearance-tag--law"
                } mb-2`}
              >
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className={`relative z-10 px-3 py-1 text-[11px] font-mono font-bold ${accent} uppercase tracking-wider`}>
                  {badge}
                </span>
              </div>
              <h2 className="text-xl font-display font-bold uppercase tracking-wider text-zinc-100 mb-2">
                {g.passTheDeviceTo} {targetPlayerName}
              </h2>
              <p className="text-xs font-medium tracking-normal text-zinc-300 leading-relaxed">
                {g.makeSureYourOpponentCanTSee}
              </p>
              </div>
            </div>
            <div className="relative z-10 w-full pt-3 mt-3 shrink-0 neo-dossier-perforation">
              <Button
                variant={isRed ? "danger" : "primary"}
                fullWidth
                onClick={onConfirmPvpPass}
                className="text-xs font-black uppercase tracking-wider h-12 min-h-[44px] touch-manipulation"
              >
                {g.onlyICanSeeTheScreen}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="relative z-10 w-full flex-1 min-h-0 flex flex-col items-center justify-start overflow-y-auto custom-scrollbar">
              <div className="my-auto w-full flex flex-col items-center">
              <div
                style={{ "--neo-vf-color": isRed ? "var(--neo-viewfinder-threat)" : "var(--neo-viewfinder-law)" } as React.CSSProperties}
                className={`relative w-16 h-16 rounded-xl ${accentBg} border flex items-center justify-center ${accent} mb-3 shrink-0`}
              >
                <span className="neo-vf-corner neo-vf-tl" />
                <span className="neo-vf-corner neo-vf-tr" />
                <span className="neo-vf-corner neo-vf-bl" />
                <span className="neo-vf-corner neo-vf-br" />
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-8 h-8">
                  <path d="M2 18h20M4 18c0-2 2-3 4-4l2-6h4l2 6c2 1 4 2 4 4M9 13h6" />
                </svg>
              </div>
              <div
                className={`neo-clearance-tag ${
                  isRed ? "neo-clearance-tag--threat" : "neo-clearance-tag--law"
                } mb-2`}
              >
                <div className="neo-clearance-spine" aria-hidden="true" />
                <span className={`relative z-10 px-3 py-1 text-[11px] font-mono font-bold ${accent} uppercase tracking-wider`}>
                  {badge}
                </span>
              </div>
              <h3 className="text-xl font-display font-bold uppercase tracking-wider text-zinc-100 mb-2">{title}</h3>

              {character && (
                <motion.div
                  layoutId={`identity-card-${character.id}`}
                  transition={{ type: "spring", stiffness: 280, damping: 28, mass: 0.8 }}
                  style={{ "--neo-vf-color": isRed ? "var(--neo-viewfinder-threat)" : "var(--neo-viewfinder-law)" } as React.CSSProperties}
                  className={`neo-dossier-folder ${
                    isRed ? "neo-dossier-folder--threat" : "neo-dossier-folder--law"
                  } relative w-full h-48 my-2 cursor-pointer group shrink-0`}
                  onClick={() => characterImage && setIsFullscreen(true)}
                >
                  <span className="neo-vf-corner neo-vf-tl" />
                  <span className="neo-vf-corner neo-vf-tr" />
                  <span className="neo-vf-corner neo-vf-bl" />
                  <span className="neo-vf-corner neo-vf-br" />
                  {characterImage ? (
                    <motion.img
                      layoutId={`identity-img-${character.id}`}
                      transition={{ type: "spring", stiffness: 280, damping: 28, mass: 0.8 }}
                      src={characterImage}
                      alt={character.name}
                      className="absolute inset-0 w-full h-full object-cover opacity-75 grayscale contrast-125 group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-background-surface flex items-center justify-center text-zinc-400 text-xs font-mono">{g.noPhoto}</div>
                  )}
                  <div className="relative z-10 mt-auto w-full bg-gradient-to-t from-background-main via-background-main/85 to-transparent p-3 pt-12 flex flex-col items-center">
                    <span className="text-[11px] font-mono text-zinc-300 mb-1">#{character.id.replace("c", "").padStart(2, "0")}</span>
                    <span className="text-xl font-display font-bold text-zinc-100 uppercase tracking-wider leading-tight text-center mb-1.5">{character.name}</span>
                    <div className="flex items-center gap-1.5 bg-background-main/85 sm:backdrop-blur-md px-2.5 py-1 rounded-full border border-white/15">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-zinc-300 shrink-0">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        <line x1="11" y1="8" x2="11" y2="14" />
                        <line x1="8" y1="11" x2="14" y2="11" />
                      </svg>
                      <span className="text-[11px] font-mono font-medium tracking-wide text-zinc-200 uppercase">{g.tapForFullPhoto}</span>
                    </div>
                  </div>
                </motion.div>
              )}
              </div>
            </div>

            <div className="relative z-10 w-full pt-3 mt-3 shrink-0 neo-dossier-perforation">
              <Button
                variant={isRed ? "danger" : "primary"}
                fullWidth
                onClick={onAcceptIdentity}
                className="text-xs font-black uppercase tracking-wider h-12 min-h-[44px] touch-manipulation"
              >
                {g.acceptIdentity}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
};
