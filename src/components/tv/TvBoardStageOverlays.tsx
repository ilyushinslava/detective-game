import { useTranslation } from "../../i18n/context";
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { LastShift } from '../../types/game';
import type { SuspenseClimaxState } from '../../utils/tvDramaturgy';
import { TvBoardIcons as Icons } from './TvBoardIcons';

export interface TvBannerState {
  id: string;
  priority: 1 | 2 | 3;
  title: string;
  subtitle?: string;
  tone: 'danger' | 'primary' | 'warning' | 'neutral';
  shiftDir?: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';
}

interface TvBoardStageBannersProps {
  currentBanner: TvBannerState | null;
  showRejectNotice: boolean;
}

export const TvBoardStageBanners: React.FC<TvBoardStageBannersProps> = ({
  currentBanner,
  showRejectNotice,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
  <>
    {/* 10-foot Режиссёрский событийный баннер над полем */}
    <AnimatePresence mode="wait">
      {currentBanner && (
        <motion.div
          key={currentBanner.id}
          data-testid="tv-event-banner"
          initial={{ opacity: 0, y: -20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.95 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="absolute top-2.5 inset-x-0 mx-auto z-40 pointer-events-none w-max max-w-[90%]"
        >
          <div
            className={`neo-clearance-tag ${
              currentBanner.tone === 'danger'
                ? 'neo-clearance-tag--threat text-rose-100'
                : 'neo-clearance-tag--law text-zinc-100'
            }`}
          >
            <div className="neo-clearance-spine" aria-hidden="true" />
            <div className="relative z-10 flex items-center space-x-3 px-4 py-2">
              {currentBanner.shiftDir ? (
                <div className="p-1 rounded-neo-control bg-white/10 text-blue-300 shrink-0">
                  {currentBanner.shiftDir === 'LEFT' && <Icons.ArrowLeft />}
                  {currentBanner.shiftDir === 'RIGHT' && <Icons.ArrowRight />}
                  {currentBanner.shiftDir === 'UP' && <Icons.ArrowUp />}
                  {currentBanner.shiftDir === 'DOWN' && <Icons.ArrowDown />}
                </div>
              ) : (
                <span
                  aria-hidden="true"
                  className={`shrink-0 ${currentBanner.tone === 'danger' ? 'text-rose-300' : 'text-blue-300'}`}
                >
                  {currentBanner.tone === 'danger' ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4">
                      <circle cx="12" cy="12" r="8" />
                      <line x1="22" y1="12" x2="18" y2="12" />
                      <line x1="6" y1="12" x2="2" y2="12" />
                      <line x1="12" y1="6" x2="12" y2="2" />
                      <line x1="12" y1="22" x2="12" y2="18" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4">
                      <circle cx="11" cy="11" r="7" />
                      <line x1="20" y1="20" x2="16.2" y2="16.2" />
                    </svg>
                  )}
                </span>
              )}
              <div className="flex min-w-0 flex-col text-left break-words">
                <span className="font-display font-black text-sm sm:text-base tracking-wider uppercase text-white drop-shadow">
                  {currentBanner.title}
                </span>
                {currentBanner.subtitle && (
                  <span className="text-xs font-mono tracking-wider text-zinc-300 opacity-90 uppercase font-semibold">
                    {currentBanner.subtitle}
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>

    <AnimatePresence mode="wait">
      {showRejectNotice && (
        <motion.div
          key="tv-reject-banner"
          data-testid="tv-reject-banner"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="absolute bottom-3 inset-x-0 mx-auto z-40 w-max max-w-[92%] pointer-events-none"
        >
          <div className="neo-clearance-tag neo-clearance-tag--threat text-rose-100 shadow-[0_0_32px_rgba(225,29,72,0.4)]">
            <div className="neo-clearance-spine" aria-hidden="true" />
            <div className="relative z-10 flex items-center space-x-3 px-5 py-3">
              <span className="shrink-0 text-rose-300" aria-hidden="true">
                <Icons.AlertCircle />
              </span>
              <span className="font-display text-base sm:text-lg 2xl:text-xl uppercase tracking-wider leading-snug whitespace-normal break-words">
                {g.actionRejectedLabel}
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  </>
);
};

interface TvBoardGridOverlaysProps {
  activeSuspenseClimax: SuspenseClimaxState | null;
  selectedLine: LastShift | { type: 'ROW' | 'COL'; index: number; direction?: 'FORWARD' | 'BACKWARD' } | null;
  showShiftPreviewBackward: boolean;
  showShiftPreviewForward: boolean;
  selectedLineDir: 'FORWARD' | 'BACKWARD' | null;
  boardSize: number;
}

export const TvBoardGridOverlays: React.FC<TvBoardGridOverlaysProps> = ({
  activeSuspenseClimax,
  selectedLine,
  showShiftPreviewBackward,
  showShiftPreviewForward,
  selectedLineDir,
  boardSize,
}) => (
  <>
    {/* Затемняющая виньетка поля и прожектор при кинематографичной кульминации задержания/обвинения */}
    {activeSuspenseClimax && (
      <motion.div
        key="tv-suspense-backdrop"
        data-testid="tv-suspense-climax"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        aria-hidden="true"
        className="absolute -inset-2 sm:-inset-2.5 2xl:-inset-3 z-[35] pointer-events-none rounded-neo-panel-large bg-black/60"
        style={{
          backgroundImage:
            activeSuspenseClimax.tone === 'threat'
              ? 'radial-gradient(circle at center, rgba(225, 29, 72, 0.22) 0%, rgba(7, 8, 11, 0.72) 70%)'
              : 'radial-gradient(circle at center, rgba(37, 99, 235, 0.22) 0%, rgba(7, 8, 11, 0.72) 70%)',
        }}
      />
    )}

    {/* Аккуратные стрелки направления сдвига по краям выбранной линии (без раскрытия секретной роли) */}
    {selectedLine && (showShiftPreviewBackward || showShiftPreviewForward) && (
      <div
        key={`shift_preview_${selectedLine.type}_${selectedLine.index}`}
        data-testid="tv-shift-preview-arrows"
        aria-hidden="true"
        className="absolute top-0 right-0 bottom-0 left-0 z-40 pointer-events-none"
      >
        {selectedLine.type === 'ROW' ? (
          <>
            {showShiftPreviewBackward && (
              <motion.div
                data-testid="tv-shift-preview-arrow-left"
                initial={{ opacity: 0, x: 6, y: '-50%', scale: 0.88 }}
                animate={{ opacity: 1, x: 0, y: '-50%', scale: selectedLineDir === 'BACKWARD' ? 1.08 : 1 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                style={{ top: `${((selectedLine.index + 0.5) / boardSize) * 100}%` }}
                className={`absolute left-1 sm:left-1.5 flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full border ${
                  selectedLineDir === 'BACKWARD'
                    ? 'bg-blue-600/95 border-blue-200 text-white shadow-[0_0_24px_rgba(37,99,235,0.95)]'
                    : 'bg-background-surface/95 border-blue-400/90 text-blue-100 shadow-[0_0_18px_rgba(37,99,235,0.75)]'
                }`}
              >
                <Icons.ArrowLeft />
              </motion.div>
            )}
            {showShiftPreviewForward && (
              <motion.div
                data-testid="tv-shift-preview-arrow-right"
                initial={{ opacity: 0, x: -6, y: '-50%', scale: 0.88 }}
                animate={{ opacity: 1, x: 0, y: '-50%', scale: selectedLineDir === 'FORWARD' ? 1.08 : 1 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                style={{ top: `${((selectedLine.index + 0.5) / boardSize) * 100}%` }}
                className={`absolute right-1 sm:right-1.5 flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full border ${
                  selectedLineDir === 'FORWARD'
                    ? 'bg-blue-600/95 border-blue-200 text-white shadow-[0_0_24px_rgba(37,99,235,0.95)]'
                    : 'bg-background-surface/95 border-blue-400/90 text-blue-100 shadow-[0_0_18px_rgba(37,99,235,0.75)]'
                }`}
              >
                <Icons.ArrowRight />
              </motion.div>
            )}
          </>
        ) : (
          <>
            {showShiftPreviewBackward && (
              <motion.div
                data-testid="tv-shift-preview-arrow-up"
                initial={{ opacity: 0, y: 6, x: '-50%', scale: 0.88 }}
                animate={{ opacity: 1, y: 0, x: '-50%', scale: selectedLineDir === 'BACKWARD' ? 1.08 : 1 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                style={{ left: `${((selectedLine.index + 0.5) / boardSize) * 100}%` }}
                className={`absolute top-1 sm:top-1.5 flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full border ${
                  selectedLineDir === 'BACKWARD'
                    ? 'bg-blue-600/95 border-blue-200 text-white shadow-[0_0_24px_rgba(37,99,235,0.95)]'
                    : 'bg-background-surface/95 border-blue-400/90 text-blue-100 shadow-[0_0_18px_rgba(37,99,235,0.75)]'
                }`}
              >
                <Icons.ArrowUp />
              </motion.div>
            )}
            {showShiftPreviewForward && (
              <motion.div
                data-testid="tv-shift-preview-arrow-down"
                initial={{ opacity: 0, y: -6, x: '-50%', scale: 0.88 }}
                animate={{ opacity: 1, y: 0, x: '-50%', scale: selectedLineDir === 'FORWARD' ? 1.08 : 1 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                style={{ left: `${((selectedLine.index + 0.5) / boardSize) * 100}%` }}
                className={`absolute bottom-1 sm:bottom-1.5 flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full border ${
                  selectedLineDir === 'FORWARD'
                    ? 'bg-blue-600/95 border-blue-200 text-white shadow-[0_0_24px_rgba(37,99,235,0.95)]'
                    : 'bg-background-surface/95 border-blue-400/90 text-blue-100 shadow-[0_0_18px_rgba(37,99,235,0.75)]'
                }`}
              >
                <Icons.ArrowDown />
              </motion.div>
            )}
          </>
        )}
      </div>
    )}
  </>
);
