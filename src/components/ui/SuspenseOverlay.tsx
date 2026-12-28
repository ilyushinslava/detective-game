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
    const buildupMs = climax.buildupMs ?? SUSPENSE_BUILDUP_MS;
    const timer = setTimeout(() => {
      setIsRevealed(true);
    }, buildupMs);
    return () => {
      clearTimeout(timer);
    };
  }, [climax, reducedMotion]);

  const outcome =
    climax?.outcome ??
    (climax?.tone === 'law' ? 'alibi' : 'caught');
  const isAlibiMiss = outcome === 'alibi';
  const isKilled = outcome === 'killed';
  const isExposed = outcome === 'exposed';
  const isCaught = outcome === 'caught';
  const isHitStamp = !isAlibiMiss;

  if (!climax) return null;

  return (
    <motion.div
      key={`${climax.targetId}-${climax.stampText}`}
      data-testid={testId}
      data-suspense-phase={isRevealed ? 'reveal' : 'buildup'}
      data-suspense-outcome={outcome}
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
              backgroundImage: isKilled
                ? 'radial-gradient(circle at center, rgba(225, 29, 72, 0.38) 0%, rgba(15, 7, 11, 0.90) 56%, rgba(7, 8, 11, 0.96) 100%)'
                : isCaught
                  ? 'radial-gradient(circle at center, rgba(245, 158, 11, 0.30) 0%, rgba(16, 11, 5, 0.88) 60%, rgba(7, 8, 11, 0.95) 100%)'
                  : isExposed
                    ? 'radial-gradient(circle at center, rgba(168, 85, 247, 0.32) 0%, rgba(14, 8, 22, 0.88) 60%, rgba(7, 8, 11, 0.95) 100%)'
                    : 'radial-gradient(circle at center, rgba(56, 189, 248, 0.24) 0%, rgba(7, 8, 11, 0.84) 64%)',
            }}
          />

          {/* Контрастная вспышка удара только для успешного задержания / разоблачения / убийства */}
          {isRevealed && isHitStamp && !reducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: isKilled ? 0.55 : 0.45 }}
              animate={{ opacity: 0 }}
              transition={{ duration: isKilled ? 0.28 : 0.35, ease: 'easeOut' }}
              className={`absolute inset-0 pointer-events-none ${
                isKilled
                  ? 'bg-rose-700/45'
                  : isCaught
                    ? 'bg-amber-500/35'
                    : 'bg-purple-600/35'
              }`}
            />
          )}

          <div className="relative z-10 flex flex-col items-center text-center gap-4 max-w-[min(100%,18rem)] sm:max-w-sm w-full">
            <span
              className={`text-xs font-mono uppercase tracking-[0.26em] font-bold ${
                isKilled
                  ? 'text-rose-300/95'
                  : isCaught
                    ? 'text-amber-300/95'
                    : isExposed
                      ? 'text-purple-300/95'
                      : 'text-sky-200/90'
              }`}
            >
              {isKilled ? g.targetEliminated : g.confirmFile}
            </span>

            {climax.targetName && (
              <span className="font-display text-lg sm:text-xl font-black uppercase tracking-wider text-white whitespace-normal break-words">
                {climax.targetName}
              </span>
            )}

            {!isRevealed ? (
              <div
                data-testid={`${testId}-reticle`}
                style={
                  isKilled
                    ? ({ '--neo-vf-color': 'var(--neo-viewfinder-threat)' } as React.CSSProperties)
                    : undefined
                }
                className="relative flex items-center justify-center w-28 h-28"
              >
                {isKilled && (
                  <>
                    <span className="neo-vf-corner neo-vf-tl" />
                    <span className="neo-vf-corner neo-vf-tr" />
                    <span className="neo-vf-corner neo-vf-bl" />
                    <span className="neo-vf-corner neo-vf-br" />
                  </>
                )}
                <motion.div
                  aria-hidden="true"
                  initial={{ scale: 0.75, opacity: 0.4 }}
                  animate={{ scale: isKilled ? [1.15, 0.86, 1.04] : [0.85, 1.18, 0.92], opacity: [0.45, 0.95, 0.45] }}
                  transition={{ duration: isKilled ? 0.36 : 0.7, repeat: Infinity, ease: 'easeInOut' }}
                  className={`absolute inset-0 rounded-full border-2 ${
                    isKilled
                      ? 'border-rose-500/75 shadow-[0_0_32px_rgba(225,29,72,0.5)]'
                      : isCaught
                        ? 'border-amber-500/80 shadow-[0_0_32px_rgba(245,158,11,0.5)]'
                        : isExposed
                          ? 'border-purple-500/80 shadow-[0_0_32px_rgba(168,85,247,0.5)]'
                          : 'border-sky-400/70 shadow-[0_0_24px_rgba(56,189,248,0.4)]'
                  }`}
                />
                <motion.div
                  aria-hidden="true"
                  initial={{ scale: 1.05, opacity: 0.35 }}
                  animate={{ scale: [1.05, 0.78, 1.05], opacity: [0.35, 0.85, 0.35] }}
                  transition={{ duration: isKilled ? 0.36 : 0.7, repeat: Infinity, ease: 'easeInOut' }}
                  className={`absolute inset-3 rounded-full border ${
                    isKilled
                      ? 'border-rose-400/65'
                      : isCaught
                        ? 'border-amber-400/65'
                        : isExposed
                          ? 'border-purple-400/65'
                          : 'border-sky-300/60'
                  }`}
                />
                <div
                  className={`w-14 h-14 rounded-full bg-background-panel/90 border flex items-center justify-center ${
                    isKilled
                      ? 'border-rose-500/65 text-rose-400'
                      : isCaught
                        ? 'border-amber-500/70 text-amber-300'
                        : isExposed
                          ? 'border-purple-500/70 text-purple-300'
                          : 'border-sky-400/60 text-sky-300'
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
                className="neo-stamp-band neo-stamp-band--large neo-stamp-band--alibi neo-stamp-band--flow relative inset-auto w-full"
              >
                <span className="neo-stamp-band-text whitespace-normal break-words text-center">{climax.stampText}</span>
              </motion.div>
            ) : isKilled ? (
              <motion.div
                data-testid={`${testId}-stamp`}
                initial={reducedMotion ? false : { opacity: 0, scale: 1.65, rotate: -9 }}
                animate={{ opacity: 1, scale: 1, rotate: -2.5 }}
                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                className="neo-stamp-band neo-stamp-band--large neo-stamp-band--dead neo-stamp-band--flow relative inset-auto w-full border-2 border-rose-500/85 bg-background-main/95 shadow-[0_0_40px_rgba(225,29,72,0.65),inset_0_0_18px_rgba(225,29,72,0.28)]"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-3 top-1.5 h-px bg-gradient-to-r from-transparent via-rose-400/80 to-transparent"
                />
                <span className="neo-stamp-band-text whitespace-normal break-words text-center tracking-[0.22em]">
                  {climax.stampText}
                </span>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-3 bottom-1.5 h-px bg-gradient-to-r from-transparent via-rose-400/80 to-transparent"
                />
              </motion.div>
            ) : isExposed ? (
              <motion.div
                data-testid={`${testId}-stamp`}
                initial={reducedMotion ? false : { opacity: 0, scale: 1.52, rotate: -10 }}
                animate={{ opacity: 1, scale: 1, rotate: -3 }}
                transition={{ type: 'spring', stiffness: 440, damping: 22 }}
                className="neo-stamp-band neo-stamp-band--large neo-stamp-band--exposed neo-stamp-band--flow relative inset-auto w-full shadow-[0_0_36px_rgba(168,85,247,0.55)]"
              >
                <span className="neo-stamp-band-text whitespace-normal break-words text-center">{climax.stampText}</span>
              </motion.div>
            ) : (
              <motion.div
                data-testid={`${testId}-stamp`}
                initial={reducedMotion ? false : { opacity: 0, scale: 1.52, rotate: 9 }}
                animate={{ opacity: 1, scale: 1, rotate: 2.5 }}
                transition={{ type: 'spring', stiffness: 440, damping: 22 }}
                className="neo-stamp-band neo-stamp-band--large neo-stamp-band--arrested neo-stamp-band--flow relative inset-auto w-full shadow-[0_0_36px_rgba(245,158,11,0.55)]"
              >
                <span className="neo-stamp-band-text whitespace-normal break-words text-center">{climax.stampText}</span>
              </motion.div>
            )}
          </div>
    </motion.div>
  );
};
