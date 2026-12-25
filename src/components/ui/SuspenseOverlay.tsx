import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '../../i18n/context';
import { Icons } from './Icons';
import {
  SUSPENSE_BUILDUP_MS,
  type SuspenseClimaxState,
} from '../../utils/tvDramaturgy';

export interface SuspenseOverlayProps {
  climax: SuspenseClimaxState | null;
  reducedMotion?: boolean;
  testId?: string;
}

/**
 * Кинематографичный оверлей-нагнетание при аресте, обвинении или разоблачении.
 * Фаза 1 (~0.75 с): затемнение, прожектор и пульсация прицела.
 * Фаза 2 (~0.90 с): удар штампа исхода («АРЕСТОВАН» / «РАСКРЫТ» / «АЛИБИ»).
 * Всегда pointer-events-none — не блокирует клики и E2E-сценарии.
 */
export const SuspenseOverlay: React.FC<SuspenseOverlayProps> = ({
  climax,
  reducedMotion = false,
  testId = 'game-suspense-overlay',
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const [isRevealed, setIsRevealed] = useState(false);

  useEffect(() => {
    if (!climax) {
      setIsRevealed(false);
      return;
    }
    if (reducedMotion) {
      setIsRevealed(true);
      return;
    }
    setIsRevealed(false);
    const timer = setTimeout(() => {
      setIsRevealed(true);
    }, SUSPENSE_BUILDUP_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [climax, reducedMotion]);

  const isAlibiMiss = climax?.outcome === 'alibi' || (climax?.outcome === undefined && climax?.tone === 'law');
  const isHitStamp = !isAlibiMiss;

  if (!climax) return null;

  return (
    <motion.div
      key={`${climax.targetId}-${climax.stampText}`}
      data-testid={testId}
      data-suspense-phase={isRevealed ? 'reveal' : 'buildup'}
      data-suspense-outcome={isAlibiMiss ? 'alibi' : climax.outcome ?? 'caught'}
      role="status"
      aria-live="assertive"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reducedMotion ? 0 : 0.2 }}
      className="fixed inset-0 z-popover pointer-events-none flex items-center justify-center p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] select-none overflow-hidden"
    >
          {/* Затемнение и радиальный прожектор */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-black/75"
            style={{
              backgroundImage: isHitStamp
                ? 'radial-gradient(circle at center, rgba(225, 29, 72, 0.30) 0%, rgba(7, 8, 11, 0.88) 62%)'
                : 'radial-gradient(circle at center, rgba(37, 99, 235, 0.24) 0%, rgba(7, 8, 11, 0.84) 64%)',
            }}
          />

          {/* Контрастная вспышка удара только для успешного задержания / разоблачения */}
          {isRevealed && isHitStamp && !reducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0.45 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="absolute inset-0 bg-rose-600/35 pointer-events-none"
            />
          )}

          <div className="relative z-10 flex flex-col items-center text-center gap-4 max-w-[min(100%,18rem)] sm:max-w-sm w-full">
            <span className="text-xs font-mono uppercase tracking-[0.26em] text-zinc-300 font-bold">
              {g.confirmFile}
            </span>

            {!isRevealed ? (
              <div
                data-testid={`${testId}-reticle`}
                className="relative flex items-center justify-center w-28 h-28"
              >
                <motion.div
                  aria-hidden="true"
                  initial={{ scale: 0.75, opacity: 0.4 }}
                  animate={{ scale: [0.85, 1.18, 0.92], opacity: [0.45, 0.9, 0.45] }}
                  transition={{ duration: 0.7, repeat: Infinity, ease: 'easeInOut' }}
                  className={`absolute inset-0 rounded-full border-2 ${
                    isHitStamp
                      ? 'border-rose-500/75 shadow-[0_0_32px_rgba(225,29,72,0.5)]'
                      : 'border-blue-500/70 shadow-[0_0_24px_rgba(37,99,235,0.4)]'
                  }`}
                />
                <motion.div
                  aria-hidden="true"
                  initial={{ scale: 1.05, opacity: 0.35 }}
                  animate={{ scale: [1.05, 0.78, 1.05], opacity: [0.35, 0.85, 0.35] }}
                  transition={{ duration: 0.7, repeat: Infinity, ease: 'easeInOut' }}
                  className={`absolute inset-3 rounded-full border ${
                    isHitStamp ? 'border-rose-400/65' : 'border-blue-400/60'
                  }`}
                />
                <div
                  className={`w-14 h-14 rounded-full bg-background-panel/90 border flex items-center justify-center ${
                    isHitStamp
                      ? 'border-rose-500/65 text-rose-400'
                      : 'border-blue-500/60 text-blue-400'
                  }`}
                >
                  <Icons.Crosshair aria-hidden="true" className="w-7 h-7" />
                </div>
              </div>
            ) : isAlibiMiss ? (
              <motion.div
                data-testid={`${testId}-stamp`}
                initial={reducedMotion ? false : { opacity: 0, scale: 0.92, x: 0 }}
                animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, x: [0, -6, 6, -3, 0] }}
                transition={{ duration: 0.42, ease: 'easeOut' }}
                className="neo-stamp-band neo-stamp-band--large neo-stamp-band--alibi relative w-full"
              >
                <span className="neo-stamp-band-text whitespace-normal break-words text-center">{climax.stampText}</span>
              </motion.div>
            ) : (
              <motion.div
                data-testid={`${testId}-stamp`}
                initial={reducedMotion ? false : { opacity: 0, scale: 1.52, rotate: -12 }}
                animate={{ opacity: 1, scale: 1, rotate: -4 }}
                transition={{ type: 'spring', stiffness: 440, damping: 22 }}
                className="neo-stamp-band neo-stamp-band--large neo-stamp-band--dead relative w-full shadow-[0_0_32px_rgba(225,29,72,0.55)]"
              >
                <span className="neo-stamp-band-text whitespace-normal break-words text-center">{climax.stampText}</span>
              </motion.div>
            )}

            {climax.targetName && (
              <span className="font-display text-lg sm:text-xl font-black uppercase tracking-wider text-white whitespace-normal break-words">
                {climax.targetName}
              </span>
            )}
          </div>
    </motion.div>
  );
};
