
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import type { Character, GameModeType, Role } from '../types/game';
import { getKillerRoleName, getDetectiveRoleName } from '../constants/gameMeta';
import { Modal, NEO_MODAL_DURATION, NEO_MODAL_EASE } from './ui/Modal';
import { getCharacterPortraitPath } from '../constants/characterImages';
import { useSpatialNavigation } from '../hooks/useSpatialNavigation';
import { useTranslation } from '../i18n/context';
import {
  RatingDeltaBadge,
  GameOverRoleCard,
  GameOverActions,
} from './gameOver';

export interface GameOverModalProps {
  winner: Role | "DRAW";
  playerRole?: Role;
  mode?: GameModeType;
  killer?: Character;
  detective?: Character;
  elapsedTime: string;
  isMultiplayer?: boolean;
  characterImages?: Record<string, { default: string }>;
  rating?: number;
  ratingDelta?: number;
  onRestart?: () => void;
  onExitToMenu?: () => void;
  onRematchSwap?: () => void;
  onRematchRandom?: () => void;
  onRematchSame?: () => void;
}

const getCharacterImageUrl = (
  id?: string,
  customImages?: Record<string, { default: string }>
): string | undefined => {
  if (!id) return undefined;
  const filename = `${id}.webp`;

  if (customImages) {
    if (customImages[`./assets/characters/${filename}`]?.default) {
      return customImages[`./assets/characters/${filename}`].default;
    }
    if (customImages[`../assets/characters/${filename}`]?.default) {
      return customImages[`../assets/characters/${filename}`].default;
    }
    if (customImages[id]?.default) {
      return customImages[id].default;
    }
  }

  return getCharacterPortraitPath(id);
};

const Icons = {
  Close: ({ className = "w-5 h-5 text-zinc-400" }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  Trophy: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-8 h-8">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.45 1-1 1H8c-.55 0-1 .45-1 1v1h10v-1c0-.55-.45-1-1-1h-1c-.55 0-1-.45-1-1v-2.34" />
      <path d="M6 4h12v7a6 6 0 0 1-12 0V4z" />
    </svg>
  ),
  Crosshair: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-8 h-8">
      <circle cx="12" cy="12" r="10" />
      <line x1="22" y1="12" x2="18" y2="12" />
      <line x1="6" y1="12" x2="2" y2="12" />
      <line x1="12" y1="6" x2="12" y2="2" />
      <line x1="12" y1="22" x2="12" y2="18" />
    </svg>
  ),
};

export const GameOverModal: React.FC<GameOverModalProps> = ({
  winner,
  playerRole,
  mode = 'MANIAC_VS_OPERATIVE',
  killer,
  detective,
  elapsedTime,
  isMultiplayer = false,
  characterImages,
  rating,
  ratingDelta,
  onRestart,
  onExitToMenu,
  onRematchSwap,
  onRematchRandom,
  onRematchSame,
}) => {
  const modalContentRef = useRef<HTMLDivElement>(null);
  const lightboxCloseRef = useRef<HTMLButtonElement>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);
  const [selectedPhotoChar, setSelectedPhotoChar] = useState<Character | null>(null);

  useSpatialNavigation({
    containerRef: modalContentRef,
    initialFocusSelector: '[data-dpad-primary="true"]',
    preventInitialScroll: true,
    enabled: !selectedPhotoChar,
  });
  const shouldReduceMotion = useReducedMotion();
  const { t, lang } = useTranslation();
  const g = t.gameplay;
  const go = t?.gameOver || {
    protocol: g.caseClosureReport,
    victoryPrefix: g.victoryCaps,
    caseSolved: g.caseSolved,
    yourVictory: g.youWin,
    yourDefeat: g.youLose,
    rating: g.rating,
    operationTime: g.operationTime,
    winner: g.winner,
    defeat: g.defeat,
    unrevealed: g.undisclosed,
    roleReveal: g.roleReveal,
    rematchSwap: g.rematchSwapRoles,
    rematchRandom: g.rematchRandomRoles,
    rematchSame: g.rematchSameRoles,
    restart: g.newInvestigation,
    exitToMenu: g.mainMenu,
  };

  useEffect(() => {
    if (!selectedPhotoChar) return;
    prevFocusedRef.current = document.activeElement as HTMLElement | null;
    const rafId = requestAnimationFrame(() => {
      lightboxCloseRef.current?.focus({ preventScroll: true });
    });
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedPhotoChar(null);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        lightboxCloseRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown, true);
      prevFocusedRef.current?.focus?.({ preventScroll: true });
    };
  }, [selectedPhotoChar]);

  const isVictory = playerRole ? winner === playerRole : true;
  const isKillerWinner = winner === 'KILLER';

  const killerTitle = getKillerRoleName(mode, lang);
  const detectiveTitle = getDetectiveRoleName(mode, lang);

  const headlineText = isKillerWinner
    ? `${go.victoryPrefix} ${killerTitle.toUpperCase()}`
    : go.caseSolved;

  const selectedImgUrl = selectedPhotoChar
    ? getCharacterImageUrl(selectedPhotoChar.id, characterImages)
    : undefined;

  const photoLightbox = (
    <AnimatePresence>
      {selectedPhotoChar && selectedImgUrl && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={selectedPhotoChar.name}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: NEO_MODAL_DURATION, ease: NEO_MODAL_EASE }}
          className="fixed inset-0 h-[100dvh] z-popover bg-neo-scrim/95 flex flex-col items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] select-none cursor-pointer"
          onClick={() => setSelectedPhotoChar(null)}
        >
          <motion.button
            ref={lightboxCloseRef}
            type="button"
            aria-label={t?.settings?.close || g.close}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: NEO_MODAL_DURATION, ease: NEO_MODAL_EASE }}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedPhotoChar(null);
            }}
            className="absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] w-11 h-11 min-w-[44px] min-h-[44px] bg-background-surface/90 border border-white/15 hover:border-white/30 rounded-full flex items-center justify-center text-zinc-400 hover:text-white active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 transition-[transform,border-color,color] duration-150 cursor-pointer z-10"
          >
            <Icons.Close className="w-5 h-5 text-zinc-400" />
          </motion.button>

          <motion.div
            layoutId={`game-over-photo-${selectedPhotoChar.id}`}
            transition={{ type: 'spring', stiffness: 280, damping: 28, mass: 0.8 }}
            className="relative max-h-[calc(100dvh-3rem)] max-w-sm w-auto aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 shadow-[0_0_50px_rgba(0,0,0,0.9)] bg-background-main"
            onClick={() => setSelectedPhotoChar(null)}
          >
            <span className="neo-vf-corner neo-vf-tl" />
            <span className="neo-vf-corner neo-vf-tr" />
            <span className="neo-vf-corner neo-vf-bl" />
            <span className="neo-vf-corner neo-vf-br" />
            <img
              src={selectedImgUrl}
              alt={selectedPhotoChar.name}
              className="w-full h-full object-cover grayscale contrast-125"
            />
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-zinc-950 via-zinc-950/80 to-transparent p-6 pt-20 flex flex-col items-center text-center">
              <span className="text-xs font-mono text-zinc-400 mb-2">
                #{selectedPhotoChar.id.replace('c', '').padStart(2, '0')}
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-zinc-100 uppercase tracking-wider leading-tight">
                {selectedPhotoChar.name}
              </h2>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      {typeof document !== 'undefined' ? createPortal(photoLightbox, document.body) : photoLightbox}

      <Modal
        isOpen={true}
        variant={isKillerWinner ? 'danger' : 'center'}
        maxWidth="max-w-md sm:max-w-lg"
        scrollable={true}
        overlayClassName="bg-neo-scrim/92"
        className="game-over-screen items-center p-5 sm:p-8"
      >
        <div ref={modalContentRef} className="w-full flex flex-col items-center">
        {/* Акцентная карточка исхода матча в стиле Neo-Noir */}
        <motion.div
          data-testid="game-over-outcome-card"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.24, delay: 0, ease: NEO_MODAL_EASE }}
          className={`game-over-outcome-card relative shrink-0 w-full rounded-neo-panel border border-t-2 p-4 sm:p-5 mb-5 flex flex-col items-center text-center overflow-hidden ${
            isKillerWinner
              ? 'border-rose-500/35 border-t-rose-500/90 bg-gradient-to-b from-rose-950/50 via-background-surface/90 to-background-main/95 shadow-[0_14px_38px_rgba(0,0,0,0.75),0_0_30px_rgba(225,29,72,0.18)]'
              : 'border-blue-500/35 border-t-blue-500/90 bg-gradient-to-b from-blue-950/50 via-background-surface/90 to-background-main/95 shadow-[0_14px_38px_rgba(0,0,0,0.75),0_0_30px_rgba(37,99,235,0.18)]'
          }`}
          style={{ '--neo-vf-color': isKillerWinner ? 'var(--neo-viewfinder-threat)' : 'var(--neo-viewfinder-law)' } as React.CSSProperties}
        >
          <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
          <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
          <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
          <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />

          <div className="game-over-decoration text-[11px] sm:text-xs font-display tracking-[0.22em] text-zinc-400 uppercase mb-3">
            {go.protocol}
          </div>

          {/* Драматичное свечение победителю: рубиновое для маньяка, сапфировое для оперативника */}
          <div
            className={`relative game-over-decoration w-16 h-16 sm:w-20 sm:h-20 rounded-neo-panel flex items-center justify-center mb-3 border transition-colors duration-500 ${
              isKillerWinner
                ? 'bg-gradient-to-br from-rose-950/90 via-rose-900/50 to-black/90 border-rose-500/70 text-rose-400 shadow-[0_0_28px_rgba(225,29,72,0.35)]'
                : 'bg-gradient-to-br from-blue-950/90 via-blue-900/40 to-black/90 border-blue-500/70 text-blue-300 shadow-[0_0_28px_rgba(37,99,235,0.35)]'
            }`}
          >
            {isKillerWinner ? <Icons.Crosshair /> : <Icons.Trophy />}
          </div>

          {/* Акцидентный заголовок Neo-Noir */}
          <h3
            className={`game-over-heading font-display text-3xl sm:text-5xl font-black uppercase tracking-wider mb-2.5 leading-tight text-center ${
              isKillerWinner
                ? 'text-rose-400 drop-shadow-[0_0_25px_rgba(225,29,72,0.45)]'
                : 'text-blue-400 drop-shadow-[0_0_25px_rgba(37,99,235,0.45)]'
            }`}
          >
            {headlineText}
          </h3>

          {playerRole && (
            <div
              className={`game-over-outcome neo-clearance-tag mb-3 ${
                isVictory ? 'neo-clearance-tag--law' : 'neo-clearance-tag--threat'
              }`}
            >
              <div className="neo-clearance-spine" />
              <span
                className={`px-3.5 py-1 text-xs font-display font-black uppercase tracking-[0.2em] ${
                  isVictory ? 'text-blue-100' : 'text-rose-100'
                }`}
              >
                {isVictory ? go.yourVictory : go.yourDefeat}
              </span>
            </div>
          )}

          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.22, delay: shouldReduceMotion ? 0 : 0.14, ease: NEO_MODAL_EASE }}
            className="game-over-details w-full pt-3 mt-1 border-t border-white/10 flex flex-col items-center gap-1"
          >
            <RatingDeltaBadge
              label={go.rating}
              rating={rating}
              ratingDelta={ratingDelta}
            />
            <p className="text-xs font-medium text-zinc-400 uppercase tracking-wide">
              {go.operationTime} <span className="font-mono font-bold tabular-nums text-zinc-100">{elapsedTime}</span>
            </p>
          </motion.div>
        </motion.div>

        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.26, delay: shouldReduceMotion ? 0 : 0.26, ease: NEO_MODAL_EASE }}
          className="shrink-0 w-full flex flex-col"
        >
          <div className="game-over-reveal-label shrink-0 w-full flex items-center justify-between mb-2">
            <span className="text-[11px] font-display font-bold uppercase tracking-[0.22em] text-zinc-400">
              {go.roleReveal}
            </span>
          </div>

          <div className="game-over-participants shrink-0 w-full grid grid-cols-2 gap-3 mb-5 text-left">
            <GameOverRoleCard
              char={killer}
              roleName={killerTitle}
              isKillerSide={true}
              isKillerWinner={isKillerWinner}
              imgUrl={getCharacterImageUrl(killer?.id, characterImages)}
              winnerLabel={go.winner}
              defeatLabel={go.defeat}
              unrevealedLabel={go.unrevealed}
              onSelectPhoto={setSelectedPhotoChar}
            />
            <GameOverRoleCard
              char={detective}
              roleName={detectiveTitle}
              isKillerSide={false}
              isKillerWinner={isKillerWinner}
              imgUrl={getCharacterImageUrl(detective?.id, characterImages)}
              winnerLabel={go.winner}
              defeatLabel={go.defeat}
              unrevealedLabel={go.unrevealed}
              onSelectPhoto={setSelectedPhotoChar}
            />
          </div>
        </motion.div>

        <div className="game-over-actions shrink-0 neo-dossier-perforation w-full pt-4">
          <GameOverActions
            isMultiplayer={isMultiplayer}
            onRestart={onRestart}
            onExitToMenu={onExitToMenu}
            onRematchSwap={onRematchSwap}
            onRematchRandom={onRematchRandom}
            onRematchSame={onRematchSame}
            translations={go}
          />
        </div>
        </div>
      </Modal>
    </>
  );
};
