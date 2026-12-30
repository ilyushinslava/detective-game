import { useEffect, useCallback } from 'react';
import { playHoverSound, playClickSound } from '../utils/tvAudio';

export interface SpatialNavigationOptions {
  containerRef?: React.RefObject<HTMLElement | null>;
  initialFocusSelector?: string;
  preventInitialScroll?: boolean;
  enabled?: boolean;
}

/**
 * Хук для навигации пультом Android TV (D-Pad: Стрелки + Enter).
 * Находит интерактивные элементы и переключает фокус по геометрическим координатам (Spatial Navigation).
 * При нажатии Enter эмулирует click() на текущем activeElement.
 */
export function useSpatialNavigation({
  containerRef,
  initialFocusSelector,
  preventInitialScroll = false,
  enabled = true,
}: SpatialNavigationOptions = {}) {
  const getFocusableElements = useCallback((): HTMLElement[] => {
    const root = containerRef?.current || document;
    const selector = 'button:not([disabled]):not([tabindex="-1"]), [tabindex="0"]:not([disabled]), textarea:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), [role="button"]:not([disabled]):not([tabindex="-1"])';
    const elements = Array.from(root.querySelectorAll<HTMLElement>(selector));
    return elements.filter((el) => {
      const style = window.getComputedStyle(el);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0' ||
        el.hasAttribute('disabled') ||
        el.closest('[inert]')
      ) {
        return false;
      }
      if (el.offsetParent !== null) return true;
      if (style.position === 'fixed') {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }
      return false;
    });
  }, [containerRef]);

  // Установка первоначального фокуса при монтировании (с ожиданием снятия inert и сетевого оверлея)
  useEffect(() => {
    if (!enabled) return;
    let observer: MutationObserver | null = null;
    let networkObserver: MutationObserver | null = null;

    const disconnectObservers = () => {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (networkObserver) {
        networkObserver.disconnect();
        networkObserver = null;
      }
    };

    const tryApplyInitialFocus = (): boolean => {
      if (typeof document === 'undefined') return true;
      if (document.querySelector('[data-tv-network-active]')) {
        if (!networkObserver && typeof MutationObserver !== 'undefined' && document.body) {
          networkObserver = new MutationObserver(() => {
            if (!document.querySelector('[data-tv-network-active]')) {
              networkObserver?.disconnect();
              networkObserver = null;
              tryApplyInitialFocus();
            }
          });
          networkObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['data-tv-network-active'],
          });
        }
        return false;
      }
      const root = containerRef?.current || document;
      const rootEl = root instanceof Element ? root : document.documentElement;
      const inertAncestor = rootEl.closest('[inert]');
      if (inertAncestor) {
        if (!observer && typeof MutationObserver !== 'undefined') {
          observer = new MutationObserver(() => {
            if (!rootEl.closest('[inert]')) {
              observer?.disconnect();
              observer = null;
              tryApplyInitialFocus();
            }
          });
          for (let cur: Element | null = rootEl; cur; cur = cur.parentElement) {
            if (cur.hasAttribute('inert') || (cur as HTMLElement).inert) {
              observer.observe(cur, { attributes: true, attributeFilter: ['inert'] });
            }
          }
        }
        return false;
      }

      if (initialFocusSelector) {
        const initialEl = root.querySelector<HTMLElement>(initialFocusSelector);
        if (initialEl && !initialEl.hasAttribute('disabled') && !initialEl.closest('[inert]')) {
          initialEl.focus({ preventScroll: preventInitialScroll });
          return true;
        }
      }
      const focusables = getFocusableElements();
      if (focusables.length > 0 && !focusables.includes(document.activeElement as HTMLElement)) {
        focusables[0].focus({ preventScroll: preventInitialScroll });
        return true;
      }
      return false;
    };

    const timer = setTimeout(() => {
      tryApplyInitialFocus();
    }, 150);

    return () => {
      clearTimeout(timer);
      disconnectObservers();
    };
  }, [enabled, initialFocusSelector, preventInitialScroll, containerRef, getFocusableElements]);

  // Обработка аппаратных кнопок пульта Android TV
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[data-tv-network-active]')) return;
      const target = document.activeElement;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      const isUp = e.key === 'ArrowUp' || e.keyCode === 38 || e.keyCode === 19;
      const isDown = e.key === 'ArrowDown' || e.keyCode === 40 || e.keyCode === 20;
      const isLeft = e.key === 'ArrowLeft' || e.keyCode === 37 || e.keyCode === 21;
      const isRight = e.key === 'ArrowRight' || e.keyCode === 39 || e.keyCode === 22;
      const isEnter = e.key === 'Enter' || e.keyCode === 13 || e.keyCode === 23 || e.keyCode === 66 || e.key === ' ';

      if (!isUp && !isDown && !isLeft && !isRight && !isEnter) {
        return;
      }

      if (isInput && (e.key === ' ' || isLeft || isRight)) return;

      const focusables = getFocusableElements();
      if (!focusables.length) return;
      const currentActive = document.activeElement as HTMLElement;
      if (!focusables.includes(currentActive)) {
        e.preventDefault();
        const root = containerRef?.current || document;
        const preferred = initialFocusSelector
          ? root.querySelector<HTMLElement>(initialFocusSelector)
          : null;
        const fallbackTarget = preferred && focusables.includes(preferred) ? preferred : focusables[0];
        fallbackTarget.focus();
        return;
      }

      if (isEnter) {
        e.preventDefault();
        playClickSound();
        currentActive.click();
        return;
      }

      const currentRect = currentActive.getBoundingClientRect();
      const currentCenterX = currentRect.left + currentRect.width / 2;
      const currentCenterY = currentRect.top + currentRect.height / 2;

      let bestElement: HTMLElement | null = null;
      let minDistance = Infinity;

      for (const el of focusables) {
        if (el === currentActive) continue;
        const rect = el.getBoundingClientRect();
        const targetCenterX = rect.left + rect.width / 2;
        const targetCenterY = rect.top + rect.height / 2;

        const dx = targetCenterX - currentCenterX;
        const dy = targetCenterY - currentCenterY;

        let isInDirection = false;
        if (isRight && dx > 15) isInDirection = true;
        if (isLeft && dx < -15) isInDirection = true;
        if (isDown && dy > 15) isInDirection = true;
        if (isUp && dy < -15) isInDirection = true;

        if (isInDirection) {
          const primaryDist = isLeft || isRight ? Math.abs(dx) : Math.abs(dy);
          const secondaryDist = isLeft || isRight ? Math.abs(dy) : Math.abs(dx);
          // Штрафуем отклонение от прямой траектории
          const distance = primaryDist + secondaryDist * 2.5;

          if (distance < minDistance) {
            minDistance = distance;
            bestElement = el;
          }
        }
      }

      if (bestElement) {
        e.preventDefault();
        bestElement.focus();
        playHoverSound();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [containerRef, enabled, getFocusableElements, initialFocusSelector]);
}
