import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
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
  const [isAmbientEnabled, setIsAmbientEnabled] = useState(soundManager.getAmbientEnabled());
  const [isHapticsEnabled, setIsHapticsEnabled] = useState(() => {
    return safeLocalStorage.getItem("crime_city_haptics") !== "false";
  });

  if (!isOpen) return null;

  return (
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
      <div className="space-y-3 mb-5 mt-1">
        {/* SFX */}
        <Card className="border-t-white/15 p-3 !rounded-neo-control flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">{t.settings.sfx}</span>
            <span className="text-[11px] text-zinc-500 font-mono mt-0.5">{t.settings.sfxDesc}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isSfxEnabled}
            onClick={() => {
              const enabled = soundManager.toggleSfx();
              setIsSfxEnabled(enabled);
            }}
            className={`w-12 h-6 shrink-0 rounded-full px-1 flex items-center transition-all duration-200 cursor-pointer ${
              isSfxEnabled
                ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                : "bg-zinc-900 border border-white/10"
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                isSfxEnabled
                  ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                  : "translate-x-0 bg-zinc-500"
              }`}
            />
          </button>
        </Card>

        {/* Ambient */}
        <Card className="border-t-white/15 p-3 !rounded-neo-control flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">{t.settings.ambient}</span>
            <span className="text-[11px] text-zinc-500 font-mono mt-0.5">{t.settings.ambientDesc}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isAmbientEnabled}
            onClick={() => {
              const enabled = soundManager.toggleAmbient();
              setIsAmbientEnabled(enabled);
            }}
            className={`w-12 h-6 shrink-0 rounded-full px-1 flex items-center transition-all duration-200 cursor-pointer ${
              isAmbientEnabled
                ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                : "bg-zinc-900 border border-white/10"
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                isAmbientEnabled
                  ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                  : "translate-x-0 bg-zinc-500"
              }`}
            />
          </button>
        </Card>

        {/* Haptics */}
        <Card className="border-t-white/15 p-3 !rounded-neo-control flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">{t.settings.haptics}</span>
            <span className="text-[11px] text-zinc-500 font-mono mt-0.5">{t.settings.hapticsDesc}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isHapticsEnabled}
            onClick={() => {
              const newVal = !isHapticsEnabled;
              setIsHapticsEnabled(newVal);
              setHapticsEnabled(newVal);
              if (newVal) triggerHaptic("medium");
            }}
            className={`w-12 h-6 shrink-0 rounded-full px-1 flex items-center transition-all duration-200 cursor-pointer ${
              isHapticsEnabled
                ? "bg-blue-600 border border-blue-400/60 shadow-[0_0_12px_rgba(37,99,235,0.4)]"
                : "bg-zinc-900 border border-white/10"
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full shadow-md transition-transform duration-200 ${
                isHapticsEnabled
                  ? "translate-x-6 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]"
                  : "translate-x-0 bg-zinc-500"
              }`}
            />
          </button>
        </Card>

        {/* Язык */}
        <Card className="border-t-white/15 p-3 !rounded-neo-control flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">{t.settings.language}</span>
            <span className="text-[11px] text-zinc-500 font-mono mt-0.5">Выберите язык / Select language</span>
          </div>
          <div className="flex gap-1.5 shrink-0">
            <button
              type="button"
              aria-pressed={lang === "ru"}
              onClick={() => setLang("ru")}
              className="neo-tab min-h-[36px] px-3.5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider"
            >
              RU
            </button>
            <button
              type="button"
              aria-pressed={lang === "en"}
              onClick={() => setLang("en")}
              className="neo-tab min-h-[36px] px-3.5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider"
            >
              EN
            </button>
          </div>
        </Card>

        {/* Управление аккаунтом */}
        <Card className="border-t-white/15 p-3 !rounded-neo-control flex items-center justify-between gap-2">
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">Аккаунт</span>
            <span className="text-[11px] text-zinc-500 font-mono mt-0.5">
              {isAnonymous ? "Анонимный профиль" : "Аккаунт защищен"}
            </span>
          </div>
          {isAnonymous ? (
            <Button
              variant="primary"
              onClick={() => setIsLoginModalOpen(true)}
              className="min-h-[40px] px-3.5 text-[11px] font-black uppercase tracking-wider cursor-pointer shrink-0"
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
              className="min-h-[40px] px-3.5 text-[11px] font-black uppercase tracking-wider text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
            >
              Выйти
            </Button>
          )}
        </Card>

        {/* Сброс локальных данных (для гостей и очистки кэша) */}
        <Card className="border-t-white/15 p-3 !rounded-neo-control flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex flex-col min-w-0">
              <span className="text-[11px] font-black text-zinc-200 uppercase tracking-widest">
                Локальные данные
              </span>
              <span className="text-[11px] text-zinc-500 font-mono mt-0.5">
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
                className="min-h-[40px] px-3 text-[11px] font-black uppercase tracking-wider text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
              >
                Сбросить локальные данные
              </Button>
            )}
          </div>

          {isResetConfirmOpen && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
              <span className="text-[11px] font-mono text-rose-300">
                Очистить кэш и профиль?
              </span>
              <div className="flex gap-1.5 shrink-0">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => {
                    soundManager.play("tapMenu");
                    setIsResetConfirmOpen(false);
                  }}
                  className="min-h-[36px] px-2.5 text-[11px] font-bold uppercase tracking-wider"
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
                  className="min-h-[36px] px-2.5 text-[11px] font-bold uppercase tracking-wider"
                >
                  Сбросить
                </Button>
              </div>
            </div>
          )}
        </Card>

        {/* Блок «О проекте» */}
        <div className="pt-2 border-t border-white/10 space-y-2">
          <div className="text-[11px] font-black text-zinc-400 uppercase tracking-widest px-1">
            О проекте
          </div>

          <div className="grid grid-cols-2 gap-2">
            {/* Кнопка обратной связи */}
            <Card
              as="button"
              variant="interactive"
              onClick={() => {
                soundManager.play("tapMenu");
                setIsFeedbackModalOpen(true);
              }}
              className="border-t-white/15 p-2.5 !rounded-neo-control flex flex-col items-start text-left cursor-pointer active:scale-95 touch-manipulation group"
            >
              <div className="flex items-center gap-1.5 text-zinc-300 group-hover:text-white">
                <Icons.MessageSquare className="w-3.5 h-3.5 text-blue-400" />
                <span className="text-[11px] font-black uppercase tracking-wider">
                  Отзыв
                </span>
              </div>
              <span className="text-[11px] text-zinc-500 font-mono mt-0.5">
                Баги и идеи
              </span>
            </Card>

            {/* Кнопка правовой информации */}
            <Card
              as="button"
              variant="interactive"
              onClick={() => {
                soundManager.play("tapMenu");
                setIsLegalModalOpen(true);
              }}
              className="border-t-white/15 p-2.5 !rounded-neo-control flex flex-col items-start text-left cursor-pointer active:scale-95 touch-manipulation group"
            >
              <div className="flex items-center gap-1.5 text-zinc-300 group-hover:text-white">
                <Icons.Scale className="w-3.5 h-3.5 text-blue-400" />
                <span className="text-[11px] font-black uppercase tracking-wider">
                  Инфо
                </span>
              </div>
              <span className="text-[11px] text-zinc-500 font-mono mt-0.5">
                Права и лицензии
              </span>
            </Card>
          </div>

          {/* Версия приложения */}
          <div className="text-center pt-1">
            <span className="text-[11px] font-mono text-zinc-500 tracking-wider uppercase">
              Версия v{GAME_CONFIG.VERSION} • Neo-Noir Detective Strategy
            </span>
          </div>
        </div>
      </div>

      <Button
        variant="secondary"
        fullWidth
        onClick={onClose}
        className="min-h-[44px] text-xs font-black tracking-widest uppercase cursor-pointer"
      >
        {t.settings.close}
      </Button>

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
    </Modal>
  );
};
