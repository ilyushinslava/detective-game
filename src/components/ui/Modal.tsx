import React, { useEffect, useId, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export interface ModalProps {
  isOpen: boolean;
  onClose?: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  variant?: 'center' | 'sheet' | 'danger';
  maxWidth?: string;
  maxWidthClassName?: string;
  className?: string;
  overlayClassName?: string;
  showCloseButton?: boolean;
  closeOnBackdrop?: boolean;
  zIndexClass?: string;
  scrollable?: boolean;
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
  className = '',
  overlayClassName = '',
  showCloseButton = false,
  closeOnBackdrop = true,
  zIndexClass = 'z-50',
  scrollable = false,
}) => {
  const resolvedMaxWidth = maxWidthClassName ?? maxWidth;
  const isSheet = variant === 'sheet';
  const isDanger = variant === 'danger';
  const titleId = useId();
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      if (previousFocusRef.current && previousFocusRef.current.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className={`fixed inset-0 ${zIndexClass} flex ${
            isSheet ? 'items-end sm:items-center justify-center p-0 sm:p-4' : 'items-center justify-center p-4'
          } bg-neo-scrim/80 backdrop-blur-sm select-none ${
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
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            initial={isSheet ? { opacity: 0, y: 24 } : { opacity: 0, scale: 0.95 }}
            animate={isSheet ? { opacity: 1, y: 0 } : { opacity: 1, scale: 1 }}
            exit={isSheet ? { opacity: 0, y: 24 } : { opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className={`w-full ${resolvedMaxWidth} neo-card neo-modal-dossier ${
              isDanger ? 'neo-modal-dossier--danger' : ''
            } ${
              isSheet ? 'rounded-t-neo-panel-large sm:rounded-neo-panel pb-[max(1.25rem,env(safe-area-inset-bottom))]' : 'rounded-neo-panel'
            } p-neo-panel shadow-2xl flex flex-col text-center relative touch-pan-y overscroll-contain ${
              scrollable ? 'max-h-full overflow-y-auto custom-scrollbar [&>*]:shrink-0' : ''
            } ${className}`}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
          >
            <div aria-hidden="true" className="neo-modal-spine" />
            {showCloseButton && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="absolute top-3 right-3 z-20 text-zinc-500 hover:text-zinc-300 transition cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center touch-manipulation"
                aria-label="Закрыть"
              >
                ✕
              </button>
            )}
            {title && (
              <div
                id={titleId}
                className={`relative z-10 font-display text-xl font-black uppercase tracking-wider text-zinc-100 pb-3 mb-4 border-b border-dashed border-white/15 ${
                  showCloseButton && onClose ? 'px-10' : ''
                }`}
              >
                {title}
              </div>
            )}
            <div className="relative z-10 flex flex-col flex-1 min-h-0">
              {children}
            </div>
            {footer && (
              <div className="neo-dossier-perforation relative z-10 mt-4 pt-3.5 flex items-center gap-2">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

