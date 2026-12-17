import React from "react";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";

export interface PauseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResume: () => void;
  onOpenRules?: () => void;
  onRemindRole?: () => void;
  onLeaveGame: () => void;
  onOpenDevPanel?: () => void;
  isSfxEnabled?: boolean;
  isAmbientEnabled?: boolean;
  isHapticsEnabled?: boolean;
  onToggleSfx?: () => void;
  onToggleAmbient?: () => void;
  onToggleHaptics?: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  isOpen,
  onClose,
  onResume,
  onOpenRules,
  onRemindRole,
  onLeaveGame,
  onOpenDevPanel,
  isSfxEnabled = true,
  isAmbientEnabled = true,
  isHapticsEnabled = true,
  onToggleSfx,
  onToggleAmbient,
  onToggleHaptics,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Пауза"
      maxWidth="max-w-sm"
      className="gap-3"
    >
      <Button
        variant="primary"
        fullWidth
        onClick={onResume}
        className="uppercase tracking-wider font-black text-xs"
      >
        Продолжить
      </Button>

      {onRemindRole && (
        <Button
          variant="secondary"
          fullWidth
          onClick={() => {
            onClose();
            onRemindRole();
          }}
          className="uppercase tracking-wider font-black text-xs"
        >
          Напомнить роль
        </Button>
      )}

      {onOpenRules && (
        <Button
          variant="secondary"
          fullWidth
          onClick={onOpenRules}
          className="uppercase tracking-wider font-black text-xs"
        >
          Справочник правил
        </Button>
      )}

      {import.meta.env.DEV && onOpenDevPanel && (
        <Button
          variant="ghost"
          fullWidth
          onClick={() => {
            onClose();
            onOpenDevPanel();
          }}
          className="border border-zinc-700/60 font-mono text-xs uppercase tracking-wider"
        >
          Панель разработчика (DEV)
        </Button>
      )}

      <Button
        variant="danger"
        fullWidth
        onClick={onLeaveGame}
        className="uppercase tracking-wider font-black text-xs"
      >
        Покинуть игру
      </Button>

      {(onToggleSfx || onToggleAmbient || onToggleHaptics) && (
        <div className="neo-dossier-perforation w-full pt-3 mt-1 flex flex-col gap-2">
          <span className="text-[11px] font-black text-zinc-400 uppercase tracking-widest text-center">
            Параметры связи
          </span>

          <div className="flex flex-col gap-2">
            {onToggleSfx && (
              <div className="neo-dossier-folder items-center justify-between p-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">
                    Звуки (SFX)
                  </span>
                  <span className="text-[11px] text-zinc-400 font-mono mt-0.5">
                    Звуковые эффекты игры
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isSfxEnabled}
                  aria-label="Звуки (SFX)"
                  onClick={onToggleSfx}
                  className="min-w-[48px] min-h-[44px] -my-2 shrink-0 flex items-center justify-center cursor-pointer touch-manipulation"
                >
                  <span
                    className={`w-12 h-6 rounded-full px-1 flex items-center transition-colors duration-200 ${
                      isSfxEnabled
                        ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                        : "bg-background-main/90 border border-white/15"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                        isSfxEnabled
                          ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                          : "translate-x-0 bg-zinc-500"
                      }`}
                    />
                  </span>
                </button>
              </div>
            )}

            {onToggleAmbient && (
              <div className="neo-dossier-folder items-center justify-between p-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">
                    Эмбиент
                  </span>
                  <span className="text-[11px] text-zinc-400 font-mono mt-0.5">
                    Фоновая музыка матча
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAmbientEnabled}
                  aria-label="Эмбиент"
                  onClick={onToggleAmbient}
                  className="min-w-[48px] min-h-[44px] -my-2 shrink-0 flex items-center justify-center cursor-pointer touch-manipulation"
                >
                  <span
                    className={`w-12 h-6 rounded-full px-1 flex items-center transition-colors duration-200 ${
                      isAmbientEnabled
                        ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                        : "bg-background-main/90 border border-white/15"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                        isAmbientEnabled
                          ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                          : "translate-x-0 bg-zinc-500"
                      }`}
                    />
                  </span>
                </button>
              </div>
            )}

            {onToggleHaptics && (
              <div className="neo-dossier-folder items-center justify-between p-3 gap-2">
                <div className="flex flex-col text-left">
                  <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">
                    Вибрация
                  </span>
                  <span className="text-[11px] text-zinc-400 font-mono mt-0.5">
                    Тактильный отклик
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isHapticsEnabled}
                  aria-label="Вибрация"
                  onClick={onToggleHaptics}
                  className="min-w-[48px] min-h-[44px] -my-2 shrink-0 flex items-center justify-center cursor-pointer touch-manipulation"
                >
                  <span
                    className={`w-12 h-6 rounded-full px-1 flex items-center transition-colors duration-200 ${
                      isHapticsEnabled
                        ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                        : "bg-background-main/90 border border-white/15"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                        isHapticsEnabled
                          ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                          : "translate-x-0 bg-zinc-500"
                      }`}
                    />
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};
