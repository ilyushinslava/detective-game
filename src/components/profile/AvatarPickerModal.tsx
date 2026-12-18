import React from 'react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { getCharacterPortraitPath } from '../../constants/characterImages';

export const AGENT_AVATARS = Array.from({ length: 50 }, (_, i) => ({ id: `c${i + 1}` }));

export interface AvatarPickerModalProps {
  isOpen: boolean;
  currentAvatarId: string;
  onSelectAvatar: (avatarId: string) => void;
  onClose: () => void;
  title?: string;
  closeLabel?: string;
}

export const AvatarPickerModal: React.FC<AvatarPickerModalProps> = ({
  isOpen,
  currentAvatarId,
  onSelectAvatar,
  onClose,
  title = 'ВЫБЕРИТЕ АВАТАР',
  closeLabel = 'Закрыть',
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeOnBackdrop={false}
      zIndexClass="z-popover"
      portal={true}
      maxWidthClassName="max-w-lg"
      overlayClassName="sm:backdrop-blur-md"
      className="p-4 sm:p-5 flex flex-col gap-3 max-h-[90dvh] overflow-hidden text-left"
    >
        <div className="flex items-center justify-between pb-2 shrink-0">
          <h3 className="text-base font-black uppercase tracking-wider text-white">{title}</h3>
          <button
            type="button"
            aria-label="Закрыть"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-neo-control text-zinc-400 hover:text-white hover:bg-white/10 text-sm font-mono cursor-pointer touch-manipulation transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            ✕
          </button>
        </div>

        <div className="neo-dossier-perforation pt-3 flex-1 min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain max-h-[60dvh] custom-scrollbar">
          <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-3 sm:gap-3.5 p-2">
            {AGENT_AVATARS.map((agent) => {
              const isSelected = currentAvatarId === agent.id;
              const portrait = getCharacterPortraitPath(agent.id);
              return (
                <button
                  key={agent.id}
                  type="button"
                  aria-label={`Выбрать аватар #${agent.id.replace('c', '')}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectAvatar(agent.id)}
                  className={`relative block w-full min-w-0 min-h-[48px] aspect-square rounded-neo-card overflow-hidden border-2 transition-transform cursor-pointer active:scale-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                    isSelected
                      ? 'border-blue-500 ring-2 ring-blue-500/40 shadow-lg'
                      : 'border-white/10 hover:border-white/30 bg-background-surface'
                  }`}
                >
                  <img
                    src={portrait}
                    alt={`Аватар ${agent.id.replace('c', '')}`}
                    width={128}
                    height={128}
                    loading="eager"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover filter contrast-110"
                  />
                  {isSelected && (
                    <>
                      <span className="neo-vf-corner neo-vf-tl" />
                      <span className="neo-vf-corner neo-vf-tr" />
                      <span className="neo-vf-corner neo-vf-bl" />
                      <span className="neo-vf-corner neo-vf-br" />
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="neo-dossier-perforation pt-3 shrink-0">
          <Button
            variant="secondary"
            onClick={onClose}
            className="w-full min-h-[44px] text-xs font-bold uppercase tracking-wider"
          >
            {closeLabel}
          </Button>
        </div>
    </Modal>
  );
};
