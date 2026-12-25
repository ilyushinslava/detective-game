import { useTranslation } from "../../i18n/context";
import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';

export const NEO_MODAL_EASE = [0.22, 1, 0.36, 1] as const;
export const NEO_MODAL_DURATION = 0.24;

interface OpenModalEntry {
  id: symbol;
  onClose?: () => void;
  pushedHistory: boolean;
  historyId?: number;
  pushedHref?: string;
}

const openModalStack: OpenModalEntry[] = [];
let bodyScrollLockCount = 0;
let savedBodyOverflow: string | null = null;
let modalHistorySeq = 0;
let pendingHistoryBacks = 0;
let popstateListenerAttached = false;

const lockBodyScroll = (): void => {
  if (typeof document === 'undefined') return;
  if (bodyScrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  bodyScrollLockCount += 1;
};

const unlockBodyScroll = (): void => {
  if (bodyScrollLockCount <= 0) return;
  bodyScrollLockCount -= 1;
  if (bodyScrollLockCount === 0 && typeof document !== 'undefined') {
    document.body.style.overflow = savedBodyOverflow ?? '';
    savedBodyOverflow = null;
  }
};

const handleGlobalPopState = (): void => {
  if (pendingHistoryBacks > 0) {
    pendingHistoryBacks -= 1;
    return;
  }
  if (openModalStack.length === 0) return;
  const top = openModalStack[openModalStack.length - 1];
  if (top.pushedHistory) {
    top.pushedHistory = false;
  }
  if (top.onClose) {
    top.onClose();
  }
};

const ensurePopStateListener = (): void => {
  if (popstateListenerAttached || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleGlobalPopState);
  popstateListenerAttached = true;
};

export const registerOpenModal = (id: symbol, onClose?: () => void): void => {
  const existingIndex = openModalStack.findIndex((entry) => entry.id === id);
  if (existingIndex !== -1) {
    const [existing] = openModalStack.splice(existingIndex, 1);
    existing.onClose = onClose;
    openModalStack.push(existing);
    return;
  }

  lockBodyScroll();

  let pushedHistory = false;
  let historyId: number | undefined;
  let pushedHref: string | undefined;
  if (onClose && typeof window !== 'undefined' && typeof window.history?.pushState === 'function') {
    ensurePopStateListener();
    try {
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      historyId = ++modalHistorySeq;
      pushedHref = window.location.href;
      window.history.pushState(
        { ...currentState, __neoModalId: historyId },
        ''
      );
      pushedHistory = true;
    } catch {
      pushedHistory = false;
      historyId = undefined;
      pushedHref = undefined;
    }
  }

  openModalStack.push({ id, onClose, pushedHistory, historyId, pushedHref });
};

export const unregisterOpenModal = (id: symbol): void => {
  const existingIndex = openModalStack.findIndex((entry) => entry.id === id);
  if (existingIndex === -1) return;

  const [removed] = openModalStack.splice(existingIndex, 1);
  unlockBodyScroll();

  if (
    removed.pushedHistory &&
    typeof window !== 'undefined' &&
    typeof window.history?.back === 'function' &&
    window.history.state?.__neoModalId === removed.historyId &&
    window.location.href === removed.pushedHref
  ) {
    pendingHistoryBacks += 1;
    try {
      window.history.back();
    } catch {
      pendingHistoryBacks = Math.max(0, pendingHistoryBacks - 1);
    }
  }
};

export const isTopModal = (id: symbol): boolean =>
  openModalStack.length > 0 && openModalStack[openModalStack.length - 1].id === id;

export const hasOpenModals = (): boolean => openModalStack.length > 0;

export const closeTopModal = (): boolean => {
  if (openModalStack.length === 0) return false;
  const top = openModalStack[openModalStack.length - 1];
  if (top.onClose) {
    top.onClose();
    return true;
  }
  return false;
};

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const getFocusableElements = (container: HTMLElement): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute('hidden') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.getAttribute('tabindex') !== '-1'
  );

export interface ModalProps {
  isOpen: boolean;
  onClose?: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  variant?: 'center' | 'sheet' | 'danger';
  maxWidth?: string;
  maxWidthClassName?: string;
  ariaLabel?: string;
  className?: string;
  overlayClassName?: string;
  showCloseButton?: boolean;
  closeOnBackdrop?: boolean;
  zIndexClass?: string;
  scrollable?: boolean;
  portal?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  variant = 'center',
  maxWidth = 'max-w-md',
  maxWidthClassName,
  ariaLabel,
  className = '',
  overlayClassName = '',
  showCloseButton = false,
  closeOnBackdrop = true,
  zIndexClass = 'z-50',
  scrollable = false,
  portal = false,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const resolvedMaxWidth = maxWidthClassName ?? maxWidth;
  const isSheet = variant === 'sheet';
  const isDanger = variant === 'danger';
  const shouldReduceMotion = useReducedMotion();
  const transitionDuration = shouldReduceMotion ? 0 : NEO_MODAL_DURATION;
  const modalTransition = { duration: transitionDuration, ease: NEO_MODAL_EASE };
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const modalIdRef = useRef<symbol | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  if (modalIdRef.current === null) {
    modalIdRef.current = Symbol('neo-modal');
  }

  const hasOnClose = Boolean(onClose);

  useEffect(() => {
    if (!isOpen) return;
    const modalId = modalIdRef.current!;
    registerOpenModal(modalId, hasOnClose ? () => onCloseRef.current?.() : undefined);
    return () => {
      unregisterOpenModal(modalId);
    };
  }, [isOpen, hasOnClose]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const markedElements: Array<{ el: HTMLElement; prevInert: boolean; prevAriaHidden: string | null }> = [];
    const rafId = window.requestAnimationFrame(() => {
      const backdrop = backdropRef.current;
      if (!backdrop) return;
      let current: HTMLElement | null = backdrop;
      while (current && current.parentElement && current !== document.body) {
        const parent: HTMLElement = current.parentElement;
        for (const sibling of Array.from(parent.children)) {
          if (sibling === current || !(sibling instanceof HTMLElement)) continue;
          if (sibling.tagName === 'SCRIPT' || sibling.tagName === 'STYLE') continue;
          const prevInert = Boolean(sibling.inert || sibling.hasAttribute('inert'));
          const prevAriaHidden = sibling.getAttribute('aria-hidden');
          if (!prevInert) {
            sibling.inert = true;
            sibling.setAttribute('inert', '');
            if (prevAriaHidden === null) {
              sibling.setAttribute('aria-hidden', 'true');
            }
            markedElements.push({ el: sibling, prevInert, prevAriaHidden });
          }
        }
        current = parent;
      }
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      for (const { el, prevInert, prevAriaHidden } of markedElements) {
        if (!el.isConnected) continue;
        el.inert = prevInert;
        if (!prevInert) {
          el.removeAttribute('inert');
        }
        if (prevAriaHidden === null) {
          el.removeAttribute('aria-hidden');
        } else {
          el.setAttribute('aria-hidden', prevAriaHidden);
        }
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const rafId = window.requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (document.activeElement && document.activeElement !== dialog && dialog.contains(document.activeElement)) return;
      const focusables = getFocusableElements(dialog);
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        dialog.focus({ preventScroll: true });
      }
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      if (previousFocusRef.current && previousFocusRef.current.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const modalId = modalIdRef.current!;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isTopModal(modalId)) return;
      if (e.key === 'Escape' && onClose) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusables = getFocusableElements(dialog);
        if (focusables.length === 0) {
          e.preventDefault();
          dialog.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (!dialog.contains(active) || active === first || active === dialog) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (!dialog.contains(active) || active === last) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const content = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={backdropRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={modalTransition}
          className={`fixed inset-0 h-[100dvh] ${zIndexClass} flex ${
            isSheet
              ? 'items-end sm:items-center justify-center p-0 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4'
              : 'items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]'
          } bg-neo-scrim/90 sm:bg-neo-scrim/80 sm:backdrop-blur-sm select-none ${
            scrollable ? 'touch-pan-y overscroll-contain' : 'modal-backdrop touch-none'
          } ${overlayClassName}`}
          onClick={closeOnBackdrop ? onClose : undefined}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            aria-label={!title ? ariaLabel : undefined}
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : isSheet
                  ? { opacity: 0, y: 20 }
                  : { opacity: 0, scale: 0.96, y: 8 }
            }
            animate={isSheet ? { opacity: 1, y: 0 } : { opacity: 1, scale: 1, y: 0 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : isSheet
                  ? { opacity: 0, y: 20 }
                  : { opacity: 0, scale: 0.96, y: 8 }
            }
            transition={modalTransition}
            className={`w-full ${resolvedMaxWidth} neo-card neo-modal-dossier will-change-[transform,opacity] ${
              isDanger ? 'neo-modal-dossier--danger' : ''
            } ${
              isSheet ? 'rounded-t-neo-panel-large sm:rounded-neo-panel pb-[max(1.25rem,env(safe-area-inset-bottom))]' : 'rounded-neo-panel'
            } p-neo-panel shadow-2xl flex flex-col text-center relative touch-pan-y overscroll-contain max-h-[calc(100dvh-1.5rem)] overflow-hidden ${className}`}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
          >
            <div aria-hidden="true" className="neo-modal-spine" />
            {title && (
              <div
                id={titleId}
                className={`relative z-10 shrink-0 font-display text-xl font-black uppercase tracking-wider text-zinc-100 pb-3 mb-4 border-b border-dashed border-white/15 ${
                  showCloseButton && onClose ? 'px-10' : ''
                }`}
              >
                {title}
              </div>
            )}
            <div
              className={`relative z-10 flex flex-col flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain custom-scrollbar ${
                scrollable ? 'modal-content-scrollable' : ''
              }`}
            >
              {children}
            </div>
            {footer && (
              <div className="neo-dossier-perforation relative z-10 shrink-0 mt-3 pt-3 flex items-center gap-2">
                {footer}
              </div>
            )}
            {showCloseButton && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="absolute top-3 right-3 z-20 text-zinc-400 hover:text-zinc-100 hover:bg-white/5 rounded-neo-control transition-colors duration-200 cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
                aria-label={g.close}
              >
                ✕
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (!portal || typeof document === 'undefined') return content;
  return createPortal(content, document.body);
};

