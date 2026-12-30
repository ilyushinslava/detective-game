import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '../../i18n/context';
import { getCharacterPortraitPath } from '../../constants/characterImages';
import { renderSilhouette } from '../character/characterSilhouettes';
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
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [climax?.targetId]);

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
  const isTvLite =
    typeof document !== 'undefined' &&
    (document.documentElement.classList.contains('tv-lite') ||
      document.documentElement.getAttribute('data-tv-perf') === 'lite');
  const disableContinuousMotion = reducedMotion || isTvLite;
  const isAlibiMiss = outcome === 'alibi';
  const isKilled = outcome === 'killed';
  const isExposed = outcome === 'exposed';
  const isCaught = outcome === 'caught';
  const isHitStamp = !isAlibiMiss;

  if (!climax) return null;

  const portraitUrl = climax.targetId ? getCharacterPortraitPath(climax.targetId) : '';
  const kickerText = !isRevealed
    ? isKilled
      ? g.targetEliminated
      : g.confirmFile
    : isAlibiMiss
      ? g.alibiConfirmed
      : isCaught
        ? g.targetArrested
        : isExposed
          ? g.identityExposed
          : g.targetEliminated;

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
      transition={{ duration: reducedMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-popover pointer-events-none flex items-center justify-center p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] select-none overflow-hidden"
    >
          {/* Затемнение и радиальный прожектор */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-black/75"
            style={{
              backgroundImage: isKilled
                ? 'radial-gradient(circle at center, rgba(225, 29, 72, 0.36) 0%, rgba(15, 7, 11, 0.92) 58%, rgba(7, 8, 11, 0.97) 100%)'
                : isCaught
                  ? 'radial-gradient(circle at center, rgba(148, 163, 184, 0.24) 0%, rgba(12, 16, 24, 0.92) 60%, rgba(7, 8, 11, 0.97) 100%)'
                  : isExposed
                    ? 'radial-gradient(circle at center, rgba(184, 93, 75, 0.32) 0%, rgba(15, 11, 11, 0.92) 60%, rgba(7, 8, 11, 0.97) 100%)'
                    : 'radial-gradient(circle at center, rgba(56, 189, 248, 0.22) 0%, rgba(7, 8, 11, 0.88) 64%)',
            }}
          />

          {/* Мягкая световая вспышка удара только для успешного задержания / разоблачения / убийства */}
          {isRevealed && isHitStamp && !reducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: isKilled ? 0.28 : 0.22 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className={`absolute inset-0 pointer-events-none ${
                isKilled
                  ? 'bg-rose-700/45'
                  : isCaught
                    ? 'bg-slate-200/20'
                    : 'bg-[#b85d4b]/30'
              }`}
            />
          )}

          <div className="relative z-10 flex flex-col items-center text-center gap-3.5 max-w-[min(100%,18rem)] sm:max-w-sm w-full">
            <span
              className={`text-xs font-mono uppercase tracking-[0.26em] font-bold ${
                isKilled
                  ? 'text-rose-300/95'
                  : isCaught
                    ? 'text-slate-200'
                    : isExposed
                      ? 'text-[#e6b8ae]'
                      : 'text-sky-200/90'
              }`}
            >
              {kickerText}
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
                  initial={disableContinuousMotion ? false : { scale: 0.88, opacity: 0.35 }}
                  animate={
                    disableContinuousMotion
                      ? { scale: 1, opacity: 0.7 }
                      : { scale: isKilled ? [1.1, 0.94, 1.02] : [0.92, 1.08, 0.96], opacity: [0.4, 0.88, 0.4] }
                  }
                  transition={
                    disableContinuousMotion
                      ? { duration: 0 }
                      : { duration: isKilled ? 1.05 : 1.25, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }
                  }
                  className={`absolute inset-0 rounded-full border-2 ${
                    isKilled
                      ? 'border-rose-500/75 shadow-[0_0_30px_rgba(225,29,72,0.5)]'
                      : isCaught
                        ? 'border-slate-300/80 shadow-[0_0_26px_rgba(148,163,184,0.38)]'
                        : isExposed
                          ? 'border-[#b85d4b] shadow-[0_0_26px_rgba(184,93,75,0.4)]'
                          : 'border-sky-400/70 shadow-[0_0_24px_rgba(56,189,248,0.35)]'
                  }`}
                />
                <motion.div
                  aria-hidden="true"
                  initial={disableContinuousMotion ? false : { scale: 1.04, opacity: 0.35 }}
                  animate={
                    disableContinuousMotion
                      ? { scale: 1, opacity: 0.6 }
                      : { scale: [1.04, 0.9, 1.04], opacity: [0.35, 0.8, 0.35] }
                  }
                  transition={
                    disableContinuousMotion
                      ? { duration: 0 }
                      : { duration: isKilled ? 1.05 : 1.25, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }
                  }
                  className={`absolute inset-3 rounded-full border ${
                    isKilled
                      ? 'border-rose-400/65'
                      : isCaught
                        ? 'border-slate-400/65'
                        : isExposed
                          ? 'border-[#e6b8ae]/65'
                          : 'border-sky-300/60'
                  }`}
                />
                <div
                  className={`w-14 h-14 rounded-full bg-background-panel/90 border flex items-center justify-center ${
                    isKilled
                      ? 'border-rose-500/65 text-rose-400'
                      : isCaught
                        ? 'border-slate-300/70 text-slate-200'
                        : isExposed
                          ? 'border-[#b85d4b]/80 text-[#e6b8ae]'
                          : 'border-sky-400/60 text-sky-300'
                  }`}
                >
                  <Icons.Crosshair aria-hidden="true" className="w-7 h-7" />
                </div>
              </div>
            ) : (
              <div className="w-full flex flex-col items-center gap-3.5">
                {(portraitUrl || climax.targetName) && (
                  <motion.div
                    initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: reducedMotion ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-neo-panel overflow-hidden bg-background-surface shadow-[0_12px_32px_rgba(0,0,0,0.82)] ${
                      isCaught
                        ? 'border-2 border-slate-300/85'
                        : isExposed
                          ? 'border border-[#b85d4b]'
                          : isKilled
                            ? 'border border-rose-500/80'
                            : 'border border-sky-400/70'
                    }`}
                  >
                    {portraitUrl && !imgError ? (
                      <img
                        src={portraitUrl}
                        alt={climax.targetName || ''}
                        draggable={false}
                        decoding="async"
                        onError={() => setImgError(true)}
                        className={`w-full h-full object-cover object-top grayscale contrast-115 ${
                          isKilled ? 'brightness-50' : 'brightness-90'
                        }`}
                      />
                    ) : (
                      <div
                        data-testid={`${testId}-portrait-fallback`}
                        className="w-full h-full flex items-center justify-center opacity-40"
                      >
                        {renderSilhouette(climax.targetId || 'fallback')}
                      </div>
                    )}
                    {isCaught && (
                      <div
                        className={`neo-arrest-gate ${reducedMotion ? '' : 'neo-arrest-gate--animate'}`}
                        aria-hidden="true"
                      >
                        <div className="neo-arrest-bars" />
                        <div className="neo-arrest-flash" />
                      </div>
                    )}
                    {isAlibiMiss && !reducedMotion && (
                      <div className="neo-fx-alibi-scan" aria-hidden="true" />
                    )}
                    {isExposed && (
                      <div className="neo-fx-exposed-frame" aria-hidden="true">
                        <span /><span /><span /><span />
                      </div>
                    )}
                    {isKilled && (
                      <>
                        <div className="neo-fx-killed-shadow" aria-hidden="true" />
                        {!reducedMotion && <div className="neo-fx-killed-glint" aria-hidden="true" />}
                      </>
                    )}
                  </motion.div>
                )}

                {isAlibiMiss ? (
                  <motion.div
                    data-testid={`${testId}-stamp`}
                    initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{
                      duration: reducedMotion ? 0 : 0.72,
                      delay: reducedMotion ? 0 : 0.24,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="neo-stamp-band neo-stamp-band--large neo-stamp-band--alibi neo-stamp-band--flow relative inset-auto w-full"
                  >
                    <span className="neo-stamp-band-text whitespace-normal break-words text-center">{climax.stampText}</span>
                  </motion.div>
                ) : isKilled ? (
                  <motion.div
                    data-testid={`${testId}-stamp`}
                    initial={reducedMotion ? false : { opacity: 0, scale: 1.14 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{
                      duration: reducedMotion ? 0 : 0.78,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="neo-stamp-band neo-stamp-band--large neo-stamp-band--dead neo-stamp-band--flow relative inset-auto w-full border-2 border-rose-500/85 bg-background-main/95 shadow-[0_0_34px_rgba(225,29,72,0.48),inset_0_0_16px_rgba(225,29,72,0.25)]"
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
                    initial={reducedMotion ? false : { opacity: 0, scale: 1.18 }}
                    animate={
                      reducedMotion
                        ? { opacity: 1, scale: 1 }
                        : { opacity: [0, 1, 1], scale: [1.18, 0.985, 1] }
                    }
                    transition={{
                      duration: reducedMotion ? 0 : 0.82,
                      times: [0, 0.68, 1],
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="neo-stamp-band neo-stamp-band--large neo-stamp-band--exposed neo-stamp-band--flow relative inset-auto w-full shadow-[0_0_28px_rgba(184,93,75,0.4)]"
                  >
                    <span className="neo-stamp-band-text whitespace-normal break-words text-center">{climax.stampText}</span>
                  </motion.div>
                ) : (
                  <motion.div
                    data-testid={`${testId}-stamp`}
                    initial={reducedMotion ? false : { opacity: 0, scale: 1.14 }}
                    animate={
                      reducedMotion
                        ? { opacity: 1, scale: 1 }
                        : { opacity: [0, 1, 1], scale: [1.14, 0.985, 1] }
                    }
                    transition={{
                      duration: reducedMotion ? 0 : 0.68,
                      delay: reducedMotion ? 0 : 0.28,
                      times: [0, 0.68, 1],
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="neo-stamp-band neo-stamp-band--large neo-stamp-band--arrested neo-stamp-band--flow relative inset-auto w-full shadow-[0_8px_24px_rgba(0,0,0,0.82)]"
                  >
                    <span className="neo-stamp-band-text whitespace-normal break-words text-center">{climax.stampText}</span>
                  </motion.div>
                )}
              </div>
            )}
          </div>
    </motion.div>
  );
};
