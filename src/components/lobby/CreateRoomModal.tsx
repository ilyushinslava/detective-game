import React, { useLayoutEffect, useRef } from "react";
import type { GameModeType } from "../../types/game";
import { GAME_MODES_META } from "../../constants/gameMeta";
import { supportsNativeDialog } from "../../hooks/useModalAccessibility";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { useTranslation } from "../../i18n/context";

export interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedMode: GameModeType;
  onSelectMode: (mode: GameModeType) => void;
  isPrivate: boolean;
  onTogglePrivate: (isPrivate: boolean) => void;
  onConfirm: () => void;
  isCreating: boolean;
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  isOpen,
  onClose,
  selectedMode,
  onSelectMode,
  isPrivate,
  onTogglePrivate,
  onConfirm,
  isCreating,
}) => {
  const { t, lang } = useTranslation();
  const cm = t.tables.createModal;
  const nativeDialog = supportsNativeDialog();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog || !nativeDialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      queueMicrotask(() => {
        if (!dialog.open && opener instanceof HTMLElement && opener.isConnected) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, [isOpen, nativeDialog]);

  if (!isOpen) return null;
  const close = () => {
    if (!isCreating) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      open={nativeDialog ? undefined : true}
      aria-label={cm.title}
      className="fixed inset-0 z-modal m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-transparent"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(event) => {
        if (!nativeDialog) return;
        event.stopPropagation();
        if (event.key !== "Tab" || event.defaultPrevented) return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), select, input");
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = document.activeElement;
        if (active === event.currentTarget || active === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
    >
      <Modal
        isOpen={isOpen}
        onClose={close}
        title={cm.title}
        maxWidth="max-w-sm"
        showCloseButton={true}
        zIndexClass="z-modal"
      >
        <div className="space-y-4 text-left mt-3">
          <div>
            <label className="text-[11px] font-black text-zinc-400 uppercase tracking-widest mb-1.5 block">
              {cm.scenario}
            </label>
            <div className="relative">
              <select
                value={selectedMode}
                onChange={(e) => onSelectMode(e.target.value as GameModeType)}
                className="w-full min-h-[44px] bg-zinc-950/80 border border-white/15 rounded-xl pl-4 pr-10 py-3 text-base [@media(hover:hover)_and_(pointer:fine)]:text-xs font-black tracking-widest text-zinc-200 focus:border-blue-500 outline-none appearance-none transition-colors uppercase shadow-inner cursor-pointer"
              >
                <option value="LINE_UP">{GAME_MODES_META.LINE_UP.title[lang]}</option>
                <option value="SECRET_SERVICE">{GAME_MODES_META.SECRET_SERVICE.title[lang]}</option>
                <option value="MANIAC_VS_OPERATIVE">{GAME_MODES_META.MANIAC_VS_OPERATIVE.title[lang]}</option>
                <option value="THIEF_HUNT">{GAME_MODES_META.THIEF_HUNT.title[lang]}</option>
              </select>
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400"
              >
                <path d="M5 7.5l5 5 5-5" />
              </svg>
            </div>
          </div>

          <label className="flex min-h-11 items-center gap-3 cursor-pointer touch-manipulation p-1">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => onTogglePrivate(e.target.checked)}
              className="w-4 h-4 shrink-0 accent-blue-500 bg-background-surface border-zinc-700 rounded-sm"
            />
            <span className="text-[11px] font-black tracking-widest text-zinc-300 uppercase">{cm.privateTable}</span>
          </label>

          <div className="flex gap-3 pt-3.5 neo-dossier-perforation">
            <Button variant="secondary" onClick={close} disabled={isCreating} className="flex-1 text-[11px] font-black tracking-widest uppercase">
              {cm.cancel}
            </Button>
            <Button
              variant="primary"
              onClick={onConfirm}
              disabled={isCreating}
              className="flex-1 text-[11px] font-black tracking-widest uppercase"
            >
              {isCreating ? cm.creating : cm.create}
            </Button>
          </div>
        </div>
      </Modal>
    </dialog>
  );
};
