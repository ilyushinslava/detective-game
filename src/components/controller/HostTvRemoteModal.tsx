import React, { useState } from 'react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Icons } from '../ui/Icons';
import { triggerHaptic } from '../../utils/haptics';

export interface HostTvRemoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDispatchAction: (action: any) => void;
  isTvPaused?: boolean;
  isTvMuted?: boolean;
}

export const HostTvRemoteModal: React.FC<HostTvRemoteModalProps> = ({
  isOpen,
  onClose,
  onDispatchAction,
  isTvPaused = false,
  isTvMuted = false,
}) => {
  const [confirmState, setConfirmState] = useState<'NONE' | 'RESTART' | 'LOBBY'>('NONE');

  const handleClose = () => {
    setConfirmState('NONE');
    onClose();
  };


  const handleTogglePause = () => {
    triggerHaptic('medium');
    onDispatchAction({ type: 'TV_TOGGLE_PAUSE' });
  };

  const handleToggleMute = () => {
    triggerHaptic('medium');
    onDispatchAction({ type: 'TV_TOGGLE_MUTE' });
  };

  const handleConfirmRestart = () => {
    triggerHaptic('heavy');
    onDispatchAction({ type: 'TV_CONFIRM_RESTART' });
    setConfirmState('NONE');
    onClose();
  };

  const handleConfirmLobby = () => {
    triggerHaptic('heavy');
    onDispatchAction({ type: 'TV_EXIT_TO_LOBBY' });
    setConfirmState('NONE');
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      closeOnBackdrop={false}
      maxWidthClassName="max-w-sm"
      overlayClassName="bg-neo-scrim/90 sm:bg-neo-scrim/85 sm:backdrop-blur-md font-sans"
      className="p-6 text-left"
    >
        <div className="flex items-center justify-between pb-4">
          <div className="flex items-center gap-2.5">
            <div className="relative w-10 h-10 rounded-xl bg-blue-950/80 border border-blue-500/40 flex items-center justify-center text-blue-400 shadow-[0_0_12px_rgba(37,99,235,0.3)]">
              <span className="neo-vf-corner neo-vf-tl" />
              <span className="neo-vf-corner neo-vf-tr" />
              <span className="neo-vf-corner neo-vf-bl" />
              <span className="neo-vf-corner neo-vf-br" />
              <Icons.Tv className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold uppercase tracking-wider text-zinc-100 font-display">
                ТВ Пульт Хоста
              </h3>
              <p className="text-[11px] font-sans text-zinc-400 uppercase tracking-widest font-semibold">
                Дистанционное управление
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Закрыть"
            onClick={() => {
              triggerHaptic('light');
              handleClose();
            }}
            className="min-w-[44px] min-h-[44px] rounded-neo-control bg-background-surface border border-white/15 text-zinc-400 hover:text-white flex items-center justify-center transition touch-manipulation active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            <Icons.Close className="w-4 h-4" />
          </button>
        </div>

        <div className="neo-dossier-perforation py-4 space-y-3">
          {confirmState === 'RESTART' ? (
            <div className="neo-dossier-folder flex-col space-y-3 p-4 border-amber-500/40 text-center">
              <p className="text-xs text-zinc-200 font-sans font-medium">
                Перезапустить матч на телевизоре для всех участников?
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  variant="secondary"
                  onClick={() => {
                    triggerHaptic('light');
                    setConfirmState('NONE');
                  }}
                  className="text-xs font-sans font-bold uppercase tracking-wider"
                >
                  ОТМЕНА
                </Button>
                <Button
                  variant="primary"
                  onClick={handleConfirmRestart}
                  className="text-xs font-sans font-bold uppercase tracking-wider"
                >
                  ДА, СБРОС
                </Button>
              </div>
            </div>
          ) : confirmState === 'LOBBY' ? (
            <div className="neo-dossier-folder neo-dossier-folder--threat flex-col space-y-3 p-4 text-center">
              <p className="text-xs text-zinc-200 font-sans font-medium">
                Прервать текущий матч и вернуть телевизор в комнату ожидания?
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  variant="secondary"
                  onClick={() => {
                    triggerHaptic('light');
                    setConfirmState('NONE');
                  }}
                  className="text-xs font-sans font-bold uppercase tracking-wider"
                >
                  ОТМЕНА
                </Button>
                <Button
                  variant="danger"
                  onClick={handleConfirmLobby}
                  className="text-xs font-sans font-bold uppercase tracking-wider"
                >
                  В ЛОББИ
                </Button>
              </div>
            </div>
          ) : (
            <>
              <Button
                data-testid="remote-pause-btn"
                variant={isTvPaused ? "primary" : "secondary"}
                fullWidth
                onClick={handleTogglePause}
                className="font-sans font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 min-h-[44px]"
              >
                <span>{isTvPaused ? 'ПРОДОЛЖИТЬ МАТЧ НА ТВ' : 'ПАУЗА НА ТВ'}</span>
              </Button>

              <Button
                variant="secondary"
                fullWidth
                onClick={handleToggleMute}
                className="font-sans font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 min-h-[44px]"
              >
                {isTvMuted ? (
                  <>
                    <Icons.VolumeOff className="w-4 h-4 text-rose-400" />
                    <span>ВКЛЮЧИТЬ ЗВУК ТВ</span>
                  </>
                ) : (
                  <>
                    <Icons.VolumeOn className="w-4 h-4 text-blue-400" />
                    <span>ВЫКЛЮЧИТЬ ЗВУК ТВ</span>
                  </>
                )}
              </Button>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  variant="secondary"
                  onClick={() => {
                    triggerHaptic('light');
                    setConfirmState('RESTART');
                  }}
                  className="font-sans font-bold text-xs uppercase tracking-wider min-h-[44px]"
                >
                  ПЕРЕЗАПУСК
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    triggerHaptic('light');
                    setConfirmState('LOBBY');
                  }}
                  className="font-sans font-bold text-xs uppercase tracking-wider min-h-[44px]"
                >
                  В ЛОББИ
                </Button>
              </div>
            </>
          )}
        </div>
    </Modal>
  );
};
