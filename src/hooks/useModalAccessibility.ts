import { useEffect, useRef, type RefObject } from "react";

export function supportsNativeDialog() {
  return typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.showModal === "function";
}

export const MODAL_FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function available(el: HTMLElement): boolean {
  if (!el.isConnected || el.matches(":disabled") || el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
  }
  return true;
}

export const getFocusableElements = (container: HTMLElement): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR)).filter(
    el => el.tabIndex >= 0 && available(el)
  );

function restoreModalFocus(previous: HTMLElement | null, closing: HTMLElement | null) {
  if (previous && previous !== document.body && available(previous)) {
    previous.focus({ preventScroll: true });
    if (document.activeElement === previous) return;
  }
  // AnimatePresence может ещё держать закрывающееся окно в DOM.
  const outside = (el: HTMLElement) => !closing?.contains(el);
  const parent = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], dialog[open]'))
    .reverse().find(el => outside(el) && available(el));
  const candidates = (parent ?? document.body).querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR);
  const target = Array.from(candidates).find(el => outside(el) && el.tabIndex >= 0 && available(el));
  (target ?? parent)?.focus({ preventScroll: true });
}

export interface UseModalAccessibilityOptions {
  /** Whether modal keyboard handling and focus management are active. */
  isOpen: boolean;
  /** Dialog container ref used for initial focus and Tab focus trap. */
  dialogRef?: RefObject<HTMLElement | null>;
  /** Called when Escape is pressed while active. */
  onClose?: () => void;
  /** Optional guard checked on keydown (for example, top-of-stack check). */
  shouldHandleKeyDown?: () => boolean;
  /** Whether Escape should also call `stopImmediatePropagation`. Default: false. */
  stopImmediatePropagationOnEscape?: boolean;
  /** Enable Tab focus trap inside `dialogRef`. Default: true. */
  trapFocus?: boolean;
  /** Focus first focusable element (or dialog) on open. Default: true. */
  autoFocus?: boolean;
  /** Save activeElement on open and restore it on close/unmount. Default: true. */
  restoreFocus?: boolean;
  /** Extra dependencies that trigger re-checking initial focus inside `dialogRef`. */
  focusDeps?: ReadonlyArray<unknown>;
  /** Reset viewport scroll on close (iOS Safari viewport shift fix). Default: false. */
  resetScrollOnClose?: boolean;
  /** Explicit flag controlling when scroll reset runs (defaults to `!isOpen` when `resetScrollOnClose` is true). */
  scrollResetActive?: boolean;
  /** Optional container whose `scrollTop` is also reset to 0. */
  scrollContainerRef?: RefObject<HTMLElement | null>;
  /** Follow-up timer delay (ms) for viewport scroll reset. Default: 160. */
  scrollResetDelayMs?: number;
}

export const useModalAccessibility = ({
  isOpen,
  dialogRef,
  onClose,
  shouldHandleKeyDown,
  stopImmediatePropagationOnEscape = false,
  trapFocus = true,
  autoFocus = true,
  restoreFocus = true,
  focusDeps = [],
  resetScrollOnClose = false,
  scrollResetActive,
  scrollContainerRef,
  scrollResetDelayMs = 160,
}: UseModalAccessibilityOptions): void => {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const shouldHandleKeyDownRef = useRef(shouldHandleKeyDown);
  shouldHandleKeyDownRef.current = shouldHandleKeyDown;

  // Save and restore focus when modal opens/closes
  useEffect(() => {
    if (!isOpen || !restoreFocus) return;
    const closing = dialogRef?.current ?? null;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      restoreModalFocus(previousFocusRef.current, closing);
      previousFocusRef.current = null;
    };
  }, [isOpen, restoreFocus, dialogRef]);

  // Move initial focus inside dialog container
  useEffect(() => {
    if (!isOpen || !autoFocus || !dialogRef) return;
    const rafId = window.requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (
        document.activeElement &&
        document.activeElement !== dialog &&
        dialog.contains(document.activeElement)
      ) {
        return;
      }
      const focusables = getFocusableElements(dialog);
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      } else {
        dialog.focus({ preventScroll: true });
      }
    });
    return () => {
      window.cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, autoFocus, dialogRef, ...focusDeps]);

  // Handle Escape close and Tab focus trap
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (shouldHandleKeyDownRef.current && !shouldHandleKeyDownRef.current()) {
        return;
      }
      if (e.key === "Escape" && onCloseRef.current) {
        e.preventDefault();
        e.stopPropagation();
        if (stopImmediatePropagationOnEscape) {
          e.stopImmediatePropagation?.();
        }
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && trapFocus && dialogRef) {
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
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, trapFocus, stopImmediatePropagationOnEscape, dialogRef]);

  // Reset viewport scroll on close (fixes iOS Safari viewport shift)
  const shouldResetScroll = resetScrollOnClose && (scrollResetActive ?? !isOpen);
  useEffect(() => {
    if (!shouldResetScroll || typeof window === "undefined") return;
    const resetViewport = () => {
      if (import.meta.env.MODE !== "test") {
        window.scrollTo(0, 0);
      }
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      if (scrollContainerRef?.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    };
    resetViewport();
    const raf = requestAnimationFrame(resetViewport);
    const timer = setTimeout(resetViewport, scrollResetDelayMs);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [shouldResetScroll, scrollContainerRef, scrollResetDelayMs]);
};
