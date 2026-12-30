import React, { useState, useEffect, useRef } from 'react';
import { soundManager } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';
import { useTranslation } from '../i18n/context';

interface SplashScreenProps {
  onComplete: () => void;
  autoDismissDelayMs?: number;
  isTv?: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onComplete,
  autoDismissDelayMs,
  isTv = false,
}) => {
  const { t } = useTranslation();
  const [isFading, setIsFading] = useState(false);
  const [isTriggered, setIsTriggered] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const completeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (completeTimerRef.current) {
        clearTimeout(completeTimerRef.current);
        completeTimerRef.current = null;
      }
    };
  }, []);

  // Изолируем меню под занавесом от скринридеров и клавиатуры (aria-hidden + inert)
  useEffect(() => {
    if (isFading) return;
    const node = containerRef.current;
    const parent = node?.parentElement;
    if (!node || !parent) return;

    const siblings = Array.from(parent.children).filter(
      (el): el is HTMLElement => el !== node && el instanceof HTMLElement
    );
    const saved = siblings.map((el) => ({
      el,
      ariaHidden: el.getAttribute('aria-hidden'),
      inert: el.inert,
    }));

    siblings.forEach((el) => {
      el.setAttribute('aria-hidden', 'true');
      el.inert = true;
    });

    node.focus({ preventScroll: true });

    return () => {
      saved.forEach(({ el, ariaHidden, inert }) => {
        if (ariaHidden === null) el.removeAttribute('aria-hidden');
        else el.setAttribute('aria-hidden', ariaHidden);
        el.inert = inert;
      });
    };
  }, [isFading]);

  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  const splashPcUrl = `${base}/splash-bg-PC.webp`;
  const splashMobileUrl = `${base}/splash-bg.webp`;

  const handleStart = () => {
    if (isTriggered) return;
    setIsTriggered(true);

    try {
      soundManager.play('splash', 0.85);
    } catch {
      // Audio autoplay fallback
    }

    triggerHaptic('medium');

    setIsFading(true);
    completeTimerRef.current = setTimeout(() => {
      completeTimerRef.current = null;
      onComplete();
    }, 400);
  };

  // Автоматический кинематографичный переход для ТВ без ожидания действий пользователя
  useEffect(() => {
    const delay = autoDismissDelayMs ?? (isTv ? 2500 : 0);
    if (delay <= 0) return;
    const timer = setTimeout(() => {
      handleStart();
    }, delay);
    return () => clearTimeout(timer);
  }, [autoDismissDelayMs, isTv]);

  useEffect(() => {
    if (isTriggered) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' ||
        e.code === 'Enter' ||
        e.key === 'Enter' ||
        e.keyCode === 13 ||
        e.keyCode === 23 ||
        e.keyCode === 66
      ) {
        e.preventDefault();
        handleStart();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isTriggered]);

  return (
    <div
      ref={containerRef}
      role={isFading ? undefined : "dialog"}
      aria-modal={isFading ? undefined : "true"}
      aria-hidden={isFading ? "true" : undefined}
      aria-label={isFading ? undefined : t.splash.ariaLabel}
      tabIndex={-1}
      onClick={!isTv ? handleStart : undefined}
      className={`fixed inset-0 z-curtain flex items-center justify-center bg-background-main transition-opacity ${
        isTv ? 'duration-200 cursor-default' : 'duration-700 cursor-pointer'
      } select-none outline-none overflow-hidden ${
        isFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden">
        <picture className="w-full h-full flex items-center justify-center">
          <source media="(min-width: 1024px)" srcSet={splashPcUrl} />
          <source media="(max-width: 1023px)" srcSet={splashMobileUrl} />
          <img
            src={splashPcUrl}
            alt={t.splash.imageAlt}
            decoding="async"
            {...({ fetchpriority: "high" } as Record<string, string>)}
            className="w-full h-full object-cover object-center opacity-95 shadow-[0_0_80px_rgba(0,0,0,0.9)]"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              if (target.src !== splashMobileUrl) target.src = splashMobileUrl;
            }}
          />
        </picture>
        <div className="absolute inset-0 bg-gradient-to-t from-background-main/90 via-transparent to-background-main/60" />
      </div>

      {/* Название игры и кнопка входа (на ТВ кнопка входа скрыта) */}
      <div className="relative z-10 w-full h-full flex flex-col justify-between items-center px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pointer-events-none">
        <div className="flex flex-col items-center text-center mt-2 sm:mt-4">
          <h1 className="font-display font-black text-3xl sm:text-5xl md:text-6xl uppercase tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] leading-none">
            {t.menu.title}
          </h1>
          <p className="mt-2 max-w-md sm:max-w-xl text-xs sm:text-sm font-sans font-medium tracking-wide leading-snug text-zinc-200/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            {t.menu.tagline}
          </p>
        </div>

        {!isTv && (
          <div className={`flex flex-col items-center mb-2 ${isFading ? "pointer-events-none" : "pointer-events-auto"}`}>
            <div className="text-[11px] sm:text-xs md:text-sm font-black tracking-widest uppercase text-white/90 border border-white/15 bg-black/85 sm:bg-black/70 sm:backdrop-blur-md px-8 py-3.5 rounded-full hover:bg-white/10 hover:border-white/30 transition-[transform,background-color,border-color] shadow-[0_0_25px_rgba(0,0,0,0.8)] active:scale-95">
              <span className="block lg:hidden">{t.splash.tapToEnter}</span>
              <span className="hidden lg:block">{t.splash.clickAnywhere}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
