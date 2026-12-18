import React, { useLayoutEffect, useRef } from "react";
import type { GameModeType } from "../../types/game";
import { GAME_MODES_META } from "../../constants/gameMeta";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";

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
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;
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
  }, [isOpen]);

  if (!isOpen) return null;
  const close = () => {
    if (!isCreating) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Протокол: Новая операция"
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-transparent"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(event) => {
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
        title="Протокол: Новая операция"
        maxWidth="max-w-sm"
        showCloseButton={true}
        zIndexClass="z-modal"
      >
        <div className="space-y-4 text-left mt-3">
          <div>
            <label className="text-[11px] font-black text-zinc-400 uppercase tracking-widest mb-1.5 block">
              Сценарий
            </label>
            <select
              value={selectedMode}
              onChange={(e) => onSelectMode(e.target.value as GameModeType)}
              className="w-full min-h-[44px] bg-zinc-950/80 border border-white/15 rounded-xl px-4 py-3 text-base [@media(hover:hover)_and_(pointer:fine)]:text-xs font-black tracking-widest text-zinc-200 focus:border-blue-500 outline-none appearance-none transition-colors uppercase shadow-inner cursor-pointer"
            >
              <option value="LINE_UP">{GAME_MODES_META.LINE_UP.title.ru}</option>
              <option value="SECRET_SERVICE">{GAME_MODES_META.SECRET_SERVICE.title.ru}</option>
              <option value="MANIAC_VS_OPERATIVE">{GAME_MODES_META.MANIAC_VS_OPERATIVE.title.ru}</option>
              <option value="THIEF_HUNT">{GAME_MODES_META.THIEF_HUNT.title.ru}</option>
            </select>
          </div>

          <div className="neo-dossier-folder neo-dossier-folder--law">
            <span className="neo-dossier-folder-spine" />
            <div className="flex-1 p-3.5 flex items-center justify-between gap-2">
              <div className="flex flex-col">
                <span className="text-[11px] font-black text-zinc-400 uppercase tracking-widest">Финансирование</span>
                <span className="text-[11px] text-zinc-300 font-sans mt-0.5">Без списания средств</span>
              </div>
              <span className="text-[11px] font-black uppercase tracking-widest text-blue-200 border border-blue-500/35 bg-blue-950/40 rounded px-2 py-0.5 shrink-0">Без ставки</span>
            </div>
          </div>

          <label className="flex min-h-11 items-center gap-3 cursor-pointer touch-manipulation p-1">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => onTogglePrivate(e.target.checked)}
              className="w-4 h-4 shrink-0 accent-blue-500 bg-background-surface border-zinc-700 rounded-sm"
            />
            <span className="text-[11px] font-black tracking-widest text-zinc-300 uppercase">Приватный стол (по коду)</span>
          </label>

          <div className="flex gap-3 pt-3.5 neo-dossier-perforation">
            <Button variant="secondary" onClick={close} disabled={isCreating} className="flex-1 text-[11px] font-black tracking-widest uppercase">
              Отмена
            </Button>
            <Button
              variant="primary"
              onClick={onConfirm}
              disabled={isCreating}
              className="flex-1 text-[11px] font-black tracking-widest uppercase"
            >
              {isCreating ? "Создание..." : "Создать"}
            </Button>
          </div>
        </div>
      </Modal>
    </dialog>
  );
};
