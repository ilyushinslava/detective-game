import { getCharacterName } from "../i18n/characterNames";
import { useTranslation } from "../i18n/context";
import React, { memo, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { Character, GameState } from "../types/game";
import { DetectiveHand } from "./DetectiveHand";
import { ThiefHand } from "./ThiefHand";
import { ArchiveState } from "./ui/ArchiveState";
import { ChronicleEntryRow } from "./CaseChronicle";

export interface GameSheetsProps {
  gameState: GameState;
  allChars?: Character[];
  characterImages?: Record<string, { default: string }>;
  isHumanTurn: boolean;
  isDetectiveTurn: boolean;
  isKillerTurn: boolean;
  isHandSheetOpen: boolean;
  setIsHandSheetOpen: (val: boolean) => void;
  previewId?: string | null;
  onPreviewChange?: (id: string | null) => void;
  isLogOpen: boolean;
  setIsLogOpen: (val: boolean) => void;
  logContainerRef?: React.RefObject<HTMLDivElement | null>;
  handleExonerateFromHand?: (id: string) => void;
  handleFastDisguise?: (id: string) => void;
}

export const GameSheets: React.FC<GameSheetsProps> = memo(({
  gameState,
  allChars,
  characterImages,
  isHumanTurn,
  isDetectiveTurn,
  isKillerTurn,
  isHandSheetOpen,
  setIsHandSheetOpen,
  previewId: controlledPreviewId,
  onPreviewChange,
  isLogOpen,
  setIsLogOpen,
  logContainerRef,
  handleExonerateFromHand,
  handleFastDisguise,
}) => {
  const { lang, t: { gameplay: g } } = useTranslation();
  const [internalPreviewId, setInternalPreviewId] = useState<string | null>(null);
  const rawPreviewId = controlledPreviewId !== undefined ? controlledPreviewId : internalPreviewId;
  const setPreviewId = (id: string | null) => {
    if (onPreviewChange) {
      onPreviewChange(id);
    } else {
      setInternalPreviewId(id);
    }
  };
  const isMask = gameState.mode === "THIEF_HUNT";
  const canChoose = isHandSheetOpen && isHumanTurn && !gameState.winner &&
    (isMask ? isKillerTurn : gameState.mode === "MANIAC_VS_OPERATIVE" && isDetectiveTurn);
  const hand = isMask ? gameState.killerHand : gameState.detectiveHand;
  const preview = canChoose && rawPreviewId && hand?.includes(rawPreviewId) ? rawPreviewId : null;
  useEffect(() => {
    if (!preview && rawPreviewId !== null) setPreviewId(null);
  }, [preview, rawPreviewId]);

  const safeChars = allChars || gameState.board?.flat() || [];
  const characterNames = safeChars.map((c) => c.name).filter(Boolean);
  const previewChar = preview ? safeChars.find((c) => c.id === preview) : null;
  const previewName = previewChar ? getCharacterName(previewChar, lang) : preview ?? "";
  const previewNum = preview ? `#${preview.replace("c", "").padStart(2, "0")}` : "";

  const handleConfirmPreview = (id: string) => {
    (isMask ? handleFastDisguise : handleExonerateFromHand)?.(id);
    setPreviewId(null);
    setIsHandSheetOpen(false);
  };

  const handleCloseHandSheet = () => {
    setPreviewId(null);
    setIsHandSheetOpen(false);
  };

  useEffect(() => {
    if (!isHandSheetOpen && !isLogOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (isHandSheetOpen) setIsHandSheetOpen(false);
        if (isLogOpen) setIsLogOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isHandSheetOpen, isLogOpen, setIsHandSheetOpen, setIsLogOpen]);

  return (
    <>
      <AnimatePresence>
        {isHandSheetOpen && !preview && (
          <motion.div
            data-testid="hand-sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-neo-scrim/85 flex flex-col justify-end"
          >
            <div
              className="absolute inset-0"
              onClick={handleCloseHandSheet}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              data-testid="hand-sheet-content"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="relative neo-card border-t border-white/10 rounded-t-neo-panel p-4 h-compact:py-2 max-h-[92dvh] h-compact:max-h-[96dvh] flex flex-col z-10 shadow-2xl"
            >
              <div className="w-12 h-1 bg-white/20 rounded-full mx-auto mb-3 h-compact:mb-1 shrink-0" />
              <div className="flex items-center justify-between mb-3 h-compact:mb-1 border-b border-white/10 pb-2.5 h-compact:pb-1 shrink-0">
                <h3 className="text-sm font-black text-zinc-100 uppercase tracking-wider">
                  {gameState.mode === "THIEF_HUNT"
                    ? g.thiefSMasks
                    : g.evidenceFileAlibis}
                </h3>
                <button
                  type="button"
                  aria-label={g.closePanel}
                  onClick={handleCloseHandSheet}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control bg-zinc-900 border border-white/10 text-zinc-400 hover:text-white flex items-center justify-center text-sm font-bold cursor-pointer transition active:scale-95 touch-manipulation"
                >
                  ✕
                </button>
              </div>

              <div className="min-h-0 overflow-y-auto overscroll-contain touch-pan-y custom-scrollbar space-y-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] pr-1">
                {gameState.mode === "MANIAC_VS_OPERATIVE" && (
                  <DetectiveHand
                    handIds={gameState.detectiveHand || []}
                    allCharacters={safeChars}
                    isDetectiveTurn={
                      Boolean(isHumanTurn && isDetectiveTurn && !gameState.winner)
                    }
                    characterImages={characterImages}
                    onExonerateFromHand={(id) => setPreviewId(id)}
                    previewId={preview}
                  />
                )}

                {gameState.mode === "THIEF_HUNT" && (
                  <ThiefHand
                    handIds={gameState.killerHand ?? []}
                    isThiefTurn={
                      Boolean(isHumanTurn && isKillerTurn && !gameState.winner)
                    }
                    characterImages={characterImages}
                    onFastDisguise={(id) => setPreviewId(id)}
                    previewId={preview}
                  />
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isHandSheetOpen && preview && (
          <motion.div
            data-testid="hand-preview-bar"
            data-card-id={preview}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", damping: 26, stiffness: 320 }}
            className="fixed inset-x-0 bottom-0 z-50 pointer-events-none px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 flex justify-center"
          >
            <div
              className={`pointer-events-auto w-full max-w-md neo-card rounded-neo-panel border ${
                isMask ? "border-rose-500/60" : "border-blue-500/60"
              } p-2.5 shadow-2xl flex items-center gap-2`}
            >
              <button
                type="button"
                data-testid="hand-preview-back"
                aria-label={isMask ? g.thiefSMasks : g.evidenceFileAlibis}
                onClick={() => setPreviewId(null)}
                className="min-w-[44px] min-h-[44px] px-2.5 rounded-neo-control bg-zinc-900 border border-white/15 text-zinc-200 hover:text-white text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer touch-manipulation"
              >
                ←
              </button>
              <button
                type="button"
                data-testid="hand-preview-confirm"
                onClick={() => handleConfirmPreview(preview)}
                className={`flex-1 min-w-0 min-h-[44px] px-3 py-1.5 rounded-neo-control ${
                  isMask ? "neo-button-danger" : "neo-button-primary"
                } flex flex-col items-center justify-center text-center cursor-pointer touch-manipulation`}
              >
                <span className="font-display text-xs sm:text-sm font-black uppercase tracking-wider text-white leading-tight break-words">
                  {isMask ? g.changeMask : g.checkAlibi}: {previewName}
                </span>
                <span className="font-mono text-[11px] text-white/80 leading-tight">
                  {previewNum}
                </span>
              </button>
              <button
                type="button"
                aria-label={g.close}
                onClick={handleCloseHandSheet}
                className="min-w-[44px] min-h-[44px] rounded-neo-control bg-zinc-900 border border-white/15 text-zinc-400 hover:text-white text-sm font-bold flex items-center justify-center shrink-0 cursor-pointer touch-manipulation"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isLogOpen && (
          <motion.div
            data-testid="log-sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-neo-scrim/85 flex flex-col justify-end"
          >
            <div
              className="absolute inset-0"
              onClick={() => setIsLogOpen(false)}
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              data-testid="log-sheet-content"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="relative neo-card border-t border-white/10 rounded-t-neo-panel p-4 max-h-[75dvh] flex flex-col z-10 shadow-2xl"
            >
              <div className="w-12 h-1 bg-white/20 rounded-full mx-auto mb-3 shrink-0" />
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5 mb-3 shrink-0">
                <div className="flex items-center gap-2">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-zinc-400 shrink-0">
                    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                    <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                  </svg>
                  <h3 className="text-sm font-black text-zinc-100 uppercase tracking-wider">
                    {g.eventLog(gameState.log.length)}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label={g.closeEventLog}
                  onClick={() => setIsLogOpen(false)}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-neo-control bg-zinc-900 border border-white/10 text-zinc-400 hover:text-white flex items-center justify-center text-sm font-bold cursor-pointer transition active:scale-95 touch-manipulation"
                >
                  ✕
                </button>
              </div>

              <div
                ref={logContainerRef as any}
                className="overflow-y-auto overscroll-contain custom-scrollbar space-y-2 pr-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
              >
                {gameState.log.length === 0 ? (
                  <ArchiveState
                    compact
                    variant="empty"
                    title={g.noEntriesYet}
                    description={g.matchEventsAndTurnsWillAppearHere}
                  />
                ) : (
                  gameState.log.map((entry, idx) => (
                    <ChronicleEntryRow
                      key={idx}
                      entry={entry}
                      stepNumber={idx + 1}
                      characterNames={characterNames}
                      compact
                    />
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
});
