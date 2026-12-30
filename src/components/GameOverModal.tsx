
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import type { Character, GameModeType, Role } from '../types/game';
import { getKillerRoleName, getDetectiveRoleName } from '../constants/gameMeta';
import { Modal, NEO_MODAL_DURATION, NEO_MODAL_EASE } from './ui/Modal';
import { Icons } from './ui/Icons';
import { getCharacterPortraitPath } from '../constants/characterImages';
import { useSpatialNavigation } from '../hooks/useSpatialNavigation';
import { useTranslation } from '../i18n/context';
import {
  RatingDeltaBadge,
  GameOverRoleCard,
  GameOverActions,
} from './gameOver';
import {
  computeMatchTitleId,
  buildCaseSharePayload,
  generateCaseSharePng,
  shareOrCopyCase,
} from '../utils/matchSummary';
import { Toast } from './Toast';

export interface GameOverModalProps {
  winner: Role | "DRAW";
  playerRole?: Role;
  mode?: GameModeType;
  killer?: Character;
  detective?: Character;
  elapsedTime: string;
  turnCount?: number;
  falseAccusations?: number;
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

export const GameOverModal: React.FC<GameOverModalProps> = ({
  winner,
  playerRole,
  mode = 'MANIAC_VS_OPERATIVE',
  killer,
  detective,
  elapsedTime,
  turnCount,
  falseAccusations,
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
  const shareResetTimerRef = useRef<number | null>(null);
  const [selectedPhotoChar, setSelectedPhotoChar] = useState<Character | null>(null);
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'shared' | 'downloaded'>('idle');
  const [shareToast, setShareToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  useSpatialNavigation({
    containerRef: modalContentRef,
    initialFocusSelector: '[data-dpad-primary="true"]',
    preventInitialScroll: true,
    enabled: !selectedPhotoChar,
  });
  const shouldReduceMotion = useReducedMotion();
  const { t, lang } = useTranslation();
  const go = t.gameOver;

  useEffect(() => {
    if (!selectedPhotoChar) return;
    prevFocusedRef.current = document.activeElement as HTMLElement | null;
    const rafId = requestAnimationFrame(() => {
      lightboxCloseRef.current?.focus({ preventScroll: true });
    });
    const handleKeyDown = (e: KeyboardEvent) => {
      const isBackKey =
        e.key === 'Escape' ||
        e.key === 'Backspace' ||
        e.key === 'BrowserBack' ||
        e.key === 'GoBack' ||
        e.keyCode === 27 ||
        e.keyCode === 4 ||
        e.keyCode === 8;
      const isConfirmKey =
        e.key === 'Enter' ||
        e.key === ' ' ||
        e.keyCode === 13 ||
        e.keyCode === 23 ||
        e.keyCode === 66;
      if (isBackKey || isConfirmKey) {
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

  useEffect(() => {
    return () => {
      if (shareResetTimerRef.current !== null) {
        window.clearTimeout(shareResetTimerRef.current);
      }
    };
  }, []);

  const isVictory = playerRole ? winner === playerRole : true;
  const isKillerWinner = winner === 'KILLER';

  const killerTitle = getKillerRoleName(mode, lang);
  const detectiveTitle = getDetectiveRoleName(mode, lang);

  const matchTitleId = computeMatchTitleId({
    winner,
    playerRole,
    mode,
    turnCount,
    falseAccusations,
  });
  const matchTitle = go.titles[matchTitleId];

  const handleShareCase = async () => {
    const shareInput = {
      lang,
      mode,
      elapsedTime,
      turnCount,
      matchTitle,
      titleLabel: go.matchTitleLabel,
      timeLabel: go.operationTime,
      turnsLabel: go.turnsCount,
    };
    const payload = buildCaseSharePayload(shareInput);
    const pngFile = await generateCaseSharePng({
      ...shareInput,
      tone: isKillerWinner ? 'threat' : 'law',
    });
    const result = await shareOrCopyCase(payload, pngFile);

    if (result === 'cancelled') return;

    if (result === 'failed') {
      setShareToast({ message: go.shareFailed, type: 'error' });
      return;
    }

    const nextStatus =
      result === 'shared'
        ? 'shared'
        : result === 'downloaded' || result === 'downloaded_and_copied'
          ? 'downloaded'
          : 'copied';

    const toastMessage =
      result === 'shared'
        ? go.shareShared
        : result === 'downloaded_and_copied'
          ? go.shareCardSavedAndCopied
          : result === 'downloaded'
            ? go.shareCardSaved
            : go.shareCopied;

    setShareStatus(nextStatus);
    setShareToast({ message: toastMessage, type: 'success' });

    if (shareResetTimerRef.current !== null) {
      window.clearTimeout(shareResetTimerRef.current);
    }
    shareResetTimerRef.current = window.setTimeout(() => {
      setShareStatus('idle');
      shareResetTimerRef.current = null;
    }, 2600);
  };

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
            aria-label={t.settings.close}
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
            <Icons.Close aria-hidden="true" className="w-5 h-5 text-zinc-400" />
          </motion.button>

          <motion.div
            layoutId={`game-over-photo-${selectedPhotoChar.id}`}
            transition={{ type: 'spring', stiffness: 280, damping: 28, mass: 0.8 }}
            className="relative max-h-[calc(100dvh-3rem)] max-w-sm w-auto aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 shadow-[0_0_50px_rgba(0,0,0,0.9)] bg-background-main"
            onClick={() => setSelectedPhotoChar(null)}
          >
            <img
              src={selectedImgUrl}
              alt={selectedPhotoChar.name}
              className="w-full h-full object-cover object-top contrast-110"
            />
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-background-main via-background-main/80 to-transparent p-6 pt-16 flex flex-col items-center text-center">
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
      <Toast
        message={shareToast?.message ?? null}
        type={shareToast?.type ?? 'success'}
        onClose={() => setShareToast(null)}
        duration={2600}
      />

      <Modal
        isOpen={true}
        variant={isKillerWinner ? 'danger' : 'center'}
        ariaLabel={headlineText}
        maxWidth="max-w-md md:max-w-4xl"
        scrollable={true}
        overlayClassName="bg-neo-scrim/92"
        className="game-over-screen !p-0 overflow-hidden bg-background-main"
      >
        <div ref={modalContentRef} className="w-full grid grid-cols-1 md:grid-cols-[42%_58%] text-left">
          {/* Левая колонка: чистый портрет победителя (object-cover object-top) */}
          <div className="border-b md:border-b-0 md:border-r border-white/[0.08] bg-background-surface">
            <GameOverRoleCard
              char={isKillerWinner ? killer : detective}
              roleName={isKillerWinner ? killerTitle : detectiveTitle}
              isKillerSide={isKillerWinner}
              isKillerWinner={isKillerWinner}
              imgUrl={getCharacterImageUrl((isKillerWinner ? killer : detective)?.id, characterImages)}
              winnerLabel={go.winner}
              defeatLabel={go.defeat}
              unrevealedLabel={go.unrevealed}
              onSelectPhoto={setSelectedPhotoChar}
            />
          </div>

          {/* Правая колонка: вердикт, плоская статистика на разделителях, соперник и реванш */}
          <motion.div
            data-testid="game-over-outcome-card"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: NEO_MODAL_EASE }}
            className="flex flex-col justify-between p-5 sm:p-7 gap-5 min-w-0 bg-background-main"
          >
            <div className="flex flex-col min-w-0">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
                {playerRole ? (
                  <div className="game-over-outcome flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isVictory ? 'bg-blue-500' : 'bg-rose-500'
                      }`}
                    />
                    <span
                      className={`text-xs font-display font-bold uppercase tracking-[0.16em] whitespace-normal break-words ${
                        isVictory ? 'text-blue-300' : 'text-rose-300'
                      }`}
                    >
                      {isVictory ? go.yourVictory : go.yourDefeat}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs font-display font-bold uppercase tracking-[0.16em] text-zinc-400">
                    {go.protocol}
                  </span>
                )}
                <span className="text-xs font-medium text-zinc-400 shrink-0">
                  {go.protocol}
                </span>
              </div>

              <h3
                className={`game-over-heading font-display text-3xl sm:text-5xl font-black uppercase tracking-wider mt-4 leading-tight whitespace-normal break-words ${
                  isKillerWinner ? 'text-rose-400' : 'text-blue-400'
                }`}
              >
                {headlineText}
              </h3>

              {/* Компактная статистика на тонких разделителях без вложенных коробок */}
              <div className="game-over-details grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 py-3.5 mt-4 border-y border-white/[0.08]">
                <div data-testid="game-over-match-title" className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {go.matchTitleLabel}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-white whitespace-normal break-words">
                    {matchTitle}
                  </span>
                </div>

                <RatingDeltaBadge
                  label={go.rating}
                  rating={rating}
                  ratingDelta={ratingDelta}
                />

                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {go.operationTime}
                  </span>
                  <div className="font-mono text-sm sm:text-base font-bold tabular-nums text-white flex flex-wrap items-baseline gap-x-2">
                    <span>{elapsedTime}</span>
                    {typeof turnCount === 'number' && turnCount > 0 && (
                      <span className="text-xs font-sans font-medium text-zinc-400">
                        {go.turnsCount}{' '}
                        <span className="font-mono font-bold tabular-nums text-zinc-100">{turnCount}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Компактная строка поверженного соперника */}
              <div className="mt-1">
                <GameOverRoleCard
                  char={isKillerWinner ? detective : killer}
                  roleName={isKillerWinner ? detectiveTitle : killerTitle}
                  isKillerSide={!isKillerWinner}
                  isKillerWinner={isKillerWinner}
                  imgUrl={getCharacterImageUrl((isKillerWinner ? detective : killer)?.id, characterImages)}
                  winnerLabel={go.winner}
                  defeatLabel={go.defeat}
                  unrevealedLabel={go.unrevealed}
                  onSelectPhoto={setSelectedPhotoChar}
                />
              </div>
            </div>

            <div className="game-over-actions shrink-0 w-full flex flex-col gap-2 pt-1">
              <GameOverActions
                isMultiplayer={isMultiplayer}
                onRestart={onRestart}
                onExitToMenu={onExitToMenu}
                onRematchSwap={onRematchSwap}
                onRematchRandom={onRematchRandom}
                onRematchSame={onRematchSame}
                onShareCase={handleShareCase}
                shareStatus={shareStatus}
                translations={go}
              />
            </div>
          </motion.div>
        </div>
      </Modal>
    </>
  );
};
