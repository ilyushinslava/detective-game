import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { soundManager } from "../../utils/audio";
import { triggerHaptic, setHapticsEnabled } from "../../utils/haptics";
import { safeLocalStorage } from "../../utils/storage";
import { useTranslation } from "../../i18n/context";
import { useAuthSafe, clearLocalAppData } from "../../contexts/AuthContext";
import { LoginModal } from "./LoginModal";
import { FeedbackModal } from "../feedback/FeedbackModal";
import { LegalModal } from "../legal/LegalModal";
import { Icons } from "../ui/Icons";
import { GAME_CONFIG } from "../../config/gameConfig";

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const { t, lang, setLang } = useTranslation();
  const { isAnonymous, signOut } = useAuthSafe();
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isLocalDataCleared, setIsLocalDataCleared] = useState(false);
  const [isSfxEnabled, setIsSfxEnabled] = useState(soundManager.getSfxEnabled());
  const [isHapticsEnabled, setIsHapticsEnabled] = useState(() => {
    return safeLocalStorage.getItem("crime_city_haptics") !== "false";
  });

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={t.settings.title}
        maxWidth="max-w-sm"
        showCloseButton={true}
        zIndexClass="z-popover"
        scrollable={true}
        className="p-5 sm:p-6 text-left max-h-[88dvh]"
      >
        <div className="space-y-2.5 mb-4">
          {/* SFX */}
          <div className="neo-dossier-folder rounded-neo-card items-center justify-between px-3.5 py-2.5 gap-3">
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{t.settings.sfx}</span>
              <span className="text-[11px] text-zinc-400 font-mono mt-0.5 leading-snug">{t.settings.sfxDesc}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isSfxEnabled}
              aria-label={t.settings.sfx}
              onClick={() => {
                const enabled = soundManager.toggleSfx();
                setIsSfxEnabled(enabled);
              }}
              className="min-w-[48px] min-h-[44px] -my-2 inline-flex items-center justify-end shrink-0 rounded-neo-control cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <span
                data-checked={isSfxEnabled ? "true" : "false"}
                style={{
                  backgroundColor: isSfxEnabled
                    ? "rgb(var(--neo-law))"
                    : "rgb(var(--neo-background-main) / 0.9)",
                  borderColor: isSfxEnabled
                    ? "rgb(var(--neo-accent-primary) / 0.75)"
                    : "var(--neo-border-medium)",
                  transform: "translateZ(0)",
                }}
                className="w-12 h-6 rounded-full px-1 flex items-center border transition-colors duration-200"
              >
                <span
                  style={{
                    transform: isSfxEnabled ? "translate3d(24px, 0, 0)" : "translate3d(0, 0, 0)",
                    backgroundColor: isSfxEnabled ? "var(--neo-text-white)" : "rgb(161 161 170)",
                  }}
                  className="w-4 h-4 rounded-full shadow-md transition-transform duration-200 ease-[var(--neo-screen-ease)]"
                />
              </span>
            </button>
          </div>

          {/* Haptics */}
          <div className="neo-dossier-folder rounded-neo-card items-center justify-between px-3.5 py-2.5 gap-3">
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{t.settings.haptics}</span>
              <span className="text-[11px] text-zinc-400 font-mono mt-0.5 leading-snug">{t.settings.hapticsDesc}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isHapticsEnabled}
              aria-label={t.settings.haptics}
              onClick={() => {
                const newVal = !isHapticsEnabled;
                setIsHapticsEnabled(newVal);
                setHapticsEnabled(newVal);
                if (newVal) triggerHaptic("medium");
              }}
              className="min-w-[48px] min-h-[44px] -my-2 inline-flex items-center justify-end shrink-0 rounded-neo-control cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <span
                data-checked={isHapticsEnabled ? "true" : "false"}
                style={{
                  backgroundColor: isHapticsEnabled
                    ? "rgb(var(--neo-law))"
                    : "rgb(var(--neo-background-main) / 0.9)",
                  borderColor: isHapticsEnabled
                    ? "rgb(var(--neo-accent-primary) / 0.75)"
                    : "var(--neo-border-medium)",
                  transform: "translateZ(0)",
                }}
                className="w-12 h-6 rounded-full px-1 flex items-center border transition-colors duration-200"
              >
                <span
                  style={{
                    transform: isHapticsEnabled ? "translate3d(24px, 0, 0)" : "translate3d(0, 0, 0)",
                    backgroundColor: isHapticsEnabled ? "var(--neo-text-white)" : "rgb(161 161 170)",
                  }}
                  className="w-4 h-4 rounded-full shadow-md transition-transform duration-200 ease-[var(--neo-screen-ease)]"
                />
              </span>
            </button>
          </div>

          {/* Язык */}
          <div className="neo-dossier-folder rounded-neo-card items-center justify-between px-3.5 py-2.5 gap-3">
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{t.settings.language}</span>
              <span className="text-[11px] text-zinc-400 font-mono mt-0.5 leading-snug">Выберите язык / Select language</span>
            </div>
            <div className="flex gap-1.5 shrink-0">
              <button
                type="button"
                aria-pressed={lang === "ru"}
                onClick={() => setLang("ru")}
                className="neo-tab min-w-[44px] min-h-[44px] px-3.5 rounded-neo-control text-xs font-black uppercase tracking-wider cursor-pointer touch-manipulation"
              >
                RU
              </button>
              <button
                type="button"
                aria-pressed={lang === "en"}
                onClick={() => setLang("en")}
                className="neo-tab min-w-[44px] min-h-[44px] px-3.5 rounded-neo-control text-xs font-black uppercase tracking-wider cursor-pointer touch-manipulation"
              >
                EN
              </button>
            </div>
          </div>

          {/* Управление аккаунтом */}
          <div className="neo-dossier-folder rounded-neo-card items-center justify-between px-3.5 py-2.5 gap-3">
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">Аккаунт</span>
              <span className="text-[11px] text-zinc-400 font-mono mt-0.5 leading-snug">
                {isAnonymous ? "Анонимный профиль" : "Аккаунт защищен"}
              </span>
            </div>
            {isAnonymous ? (
              <Button
                variant="primary"
                onClick={() => setIsLoginModalOpen(true)}
                className="min-h-[44px] min-w-[44px] px-4 rounded-neo-control text-xs font-black uppercase tracking-wider cursor-pointer shrink-0 touch-manipulation"
              >
                Войти
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={() => {
                  soundManager.play("tapMenu");
                  signOut();
                }}
                className="min-h-[44px] min-w-[44px] px-4 rounded-neo-control text-xs font-black uppercase tracking-wider text-rose-400 hover:text-rose-300 cursor-pointer shrink-0 touch-manipulation"
              >
                Выйти
              </Button>
            )}
          </div>

          {/* Сброс локальных данных (для гостей и очистки кэша) */}
          <div className="neo-dossier-folder rounded-neo-card flex-col px-3.5 py-2.5 gap-2.5">
            <div className="flex items-center justify-between gap-2.5 flex-wrap">
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                  Локальные данные
                </span>
                <span className="text-[11px] text-zinc-400 font-mono mt-0.5 leading-snug">
                  {isLocalDataCleared ? "Кэш и данные очищены" : "Гостевой профиль и кэш"}
                </span>
              </div>
              {!isResetConfirmOpen && (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    soundManager.play("tapMenu");
                    setIsResetConfirmOpen(true);
                    setIsLocalDataCleared(false);
                  }}
                  className="min-h-[44px] px-3.5 rounded-neo-control text-[11px] font-black uppercase tracking-wider text-rose-400 hover:text-rose-300 cursor-pointer shrink-0 touch-manipulation"
                >
                  Сбросить локальные данные
                </Button>
              )}
            </div>

            {isResetConfirmOpen && (
              <div className="neo-dossier-perforation flex items-center justify-between gap-2.5 flex-wrap pt-3">
                <span className="text-[11px] font-mono text-rose-300 leading-snug">
                  Очистить кэш и профиль?
                </span>
                <div className="flex gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => {
                      soundManager.play("tapMenu");
                      setIsResetConfirmOpen(false);
                    }}
                    className="min-h-[44px] min-w-[44px] px-3.5 rounded-neo-control text-[11px] font-bold uppercase tracking-wider touch-manipulation"
                  >
                    Отмена
                  </Button>
                  <Button
                    variant="danger"
                    type="button"
                    onClick={() => {
                      soundManager.play("confirm");
                      triggerHaptic("success");
                      clearLocalAppData({ includeProfileKeys: true });
                      setIsResetConfirmOpen(false);
                      setIsLocalDataCleared(true);
                    }}
                    className="min-h-[44px] min-w-[44px] px-3.5 rounded-neo-control text-[11px] font-bold uppercase tracking-wider touch-manipulation"
                  >
                    Сбросить
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Блок «О проекте» */}
          <div className="neo-dossier-perforation pt-3.5 space-y-2.5">
            <div className="text-[11px] font-black text-zinc-400 uppercase tracking-widest px-1">
              О проекте
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Кнопка обратной связи */}
              <button
                type="button"
                onClick={() => {
                  soundManager.play("tapMenu");
                  setIsFeedbackModalOpen(true);
                }}
                className="neo-dossier-folder rounded-neo-card flex-col items-start justify-center text-left min-h-[56px] p-3 cursor-pointer active:scale-[0.98] transition-transform duration-150 touch-manipulation group hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              >
                <div className="flex items-center gap-1.5 text-zinc-200 group-hover:text-white">
                  <Icons.MessageSquare className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Отзыв
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400 font-mono mt-0.5 leading-snug">
                  Баги и идеи
                </span>
              </button>

              {/* Кнопка правовой информации */}
              <button
                type="button"
                onClick={() => {
                  soundManager.play("tapMenu");
                  setIsLegalModalOpen(true);
                }}
                className="neo-dossier-folder rounded-neo-card flex-col items-start justify-center text-left min-h-[56px] p-3 cursor-pointer active:scale-[0.98] transition-transform duration-150 touch-manipulation group hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              >
                <div className="flex items-center gap-1.5 text-zinc-200 group-hover:text-white">
                  <Icons.Scale className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Инфо
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400 font-mono mt-0.5 leading-snug">
                  Права и лицензии
                </span>
              </button>
            </div>

            {/* Версия приложения */}
            <div className="text-center pt-1">
              <span className="text-[11px] font-mono text-zinc-400 tracking-wider uppercase">
                Версия v{GAME_CONFIG.VERSION} • Neo-Noir Detective Strategy
              </span>
            </div>
          </div>
        </div>

        <Button
          variant="secondary"
          fullWidth
          onClick={onClose}
          className="min-h-[44px] rounded-neo-control text-xs font-black tracking-widest uppercase cursor-pointer touch-manipulation"
        >
          {t.settings.close}
        </Button>
      </Modal>

      {/* Модальное окно входа */}
      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onSuccess={() => {
          onClose();
        }}
      />

      {/* Модальное окно обратной связи */}
      <FeedbackModal
        isOpen={isFeedbackModalOpen}
        onClose={() => setIsFeedbackModalOpen(false)}
      />

      {/* Модальное окно правовой информации */}
      <LegalModal
        isOpen={isLegalModalOpen}
        onClose={() => setIsLegalModalOpen(false)}
      />
    </>
  );
};
