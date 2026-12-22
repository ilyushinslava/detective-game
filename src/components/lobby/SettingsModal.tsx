import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { soundManager } from "../../utils/audio";
import { triggerHaptic, setHapticsEnabled } from "../../utils/haptics";
import { safeLocalStorage } from "../../utils/storage";
import { useTranslation } from "../../i18n/context";
import { ru } from "../../i18n/ru";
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
  const s = { ...ru.settings, ...t?.settings };
  const a = { ...ru.auth, ...t?.auth };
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
        portal={true}
        scrollable={true}
        className="p-4 sm:p-6 text-left max-h-[92dvh]"
        footer={
          <Button
            variant="secondary"
            fullWidth
            onClick={onClose}
            className="min-h-[44px] rounded-neo-control text-xs font-black tracking-widest uppercase cursor-pointer touch-manipulation"
          >
            {t.settings.close}
          </Button>
        }
      >
        <div className="space-y-3.5 text-left">
          <div className="rounded-neo-card bg-background-surface/65 border border-white/[0.08] divide-y divide-white/[0.07]">
            {/* SFX */}
            <div className="flex items-center justify-between px-3.5 py-3 gap-3 text-left">
              <div className="flex flex-col items-start text-left min-w-0">
                <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{t.settings.sfx}</span>
                <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">{t.settings.sfxDesc}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isSfxEnabled}
                aria-label={t.settings.sfx}
                onClick={() => {
                  triggerHaptic("selection");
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
            <div className="flex items-center justify-between px-3.5 py-3 gap-3 text-left">
              <div className="flex flex-col items-start text-left min-w-0">
                <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{t.settings.haptics}</span>
                <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">{t.settings.hapticsDesc}</span>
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
            <div className="flex items-center justify-between px-3.5 py-3 gap-3 text-left">
              <div className="flex flex-col items-start text-left min-w-0">
                <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{t.settings.language}</span>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-pressed={lang === "ru"}
                  onClick={() => {
                    if (lang !== "ru") triggerHaptic("selection");
                    setLang("ru");
                  }}
                  className="neo-tab min-w-[44px] min-h-[44px] px-3.5 rounded-neo-control text-xs font-black uppercase tracking-wider cursor-pointer touch-manipulation"
                >
                  RU
                </button>
                <button
                  type="button"
                  aria-pressed={lang === "en"}
                  onClick={() => {
                    if (lang !== "en") triggerHaptic("selection");
                    setLang("en");
                  }}
                  className="neo-tab min-w-[44px] min-h-[44px] px-3.5 rounded-neo-control text-xs font-black uppercase tracking-wider cursor-pointer touch-manipulation"
                >
                  EN
                </button>
              </div>
            </div>

            {/* Управление аккаунтом */}
            <div className="flex items-center justify-between px-3.5 py-3 gap-3 text-left">
              <div className="flex flex-col items-start text-left min-w-0">
                <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{a.account}</span>
                <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                  {isAnonymous ? a.anonymousProfile : a.accountProtected}
                </span>
              </div>
              {isAnonymous ? (
                <Button
                  variant="primary"
                  onClick={() => setIsLoginModalOpen(true)}
                  className="min-h-[44px] min-w-[44px] px-4 rounded-neo-control text-xs font-black uppercase tracking-wider cursor-pointer shrink-0 touch-manipulation"
                >
                  {a.signInBtn}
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
                  {a.signOut}
                </Button>
              )}
            </div>

            {/* Сброс локальных данных */}
            <div className="flex flex-col px-3.5 py-3 gap-2.5 text-left">
              <div className="flex items-center justify-between gap-2.5 flex-wrap">
                <div className="flex flex-col items-start text-left min-w-0">
                  <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                    {s.localData}
                  </span>
                  <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                    {isLocalDataCleared ? s.localDataCleared : s.localDataDesc}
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
                    className="min-h-[44px] px-3 rounded-neo-control text-[11px] font-bold uppercase tracking-wider text-rose-400 hover:text-rose-300 cursor-pointer shrink-0 touch-manipulation"
                  >
                    {s.reset}
                  </Button>
                )}
              </div>

              {isResetConfirmOpen && (
                <div className="border-t border-white/10 flex items-center justify-between gap-2.5 flex-wrap pt-2.5">
                  <span className="text-[11px] text-rose-300 leading-snug">
                    {s.resetConfirm}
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
                      {s.cancel}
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
                      {s.reset}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Блок «О проекте» */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundManager.play("tapMenu");
                  setIsFeedbackModalOpen(true);
                }}
                className="rounded-neo-card bg-background-surface/65 border border-white/[0.08] flex flex-col items-start justify-center text-left min-h-[52px] p-3 cursor-pointer active:scale-[0.98] transition-colors touch-manipulation group hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              >
                <div className="flex items-center gap-1.5 text-zinc-200 group-hover:text-white">
                  <Icons.MessageSquare className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider">
                    {s.feedback}
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                  {s.feedbackDesc}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundManager.play("tapMenu");
                  setIsLegalModalOpen(true);
                }}
                className="rounded-neo-card bg-background-surface/65 border border-white/[0.08] flex flex-col items-start justify-center text-left min-h-[52px] p-3 cursor-pointer active:scale-[0.98] transition-colors touch-manipulation group hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              >
                <div className="flex items-center gap-1.5 text-zinc-200 group-hover:text-white">
                  <Icons.Scale className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider">
                    {s.info}
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                  {s.infoDesc}
                </span>
              </button>
            </div>

            <div className="text-center pt-1">
              <span className="text-[11px] font-mono text-zinc-500 tracking-wider">
                v{GAME_CONFIG.VERSION}
              </span>
            </div>
          </div>
        </div>
      </Modal>

      {/* Модальное окно входа */}
      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onSuccess={() => {
          onClose();
        }}
        zIndexClass="z-[70]"
      />

      {/* Модальное окно обратной связи */}
      <FeedbackModal
        isOpen={isFeedbackModalOpen}
        onClose={() => setIsFeedbackModalOpen(false)}
        zIndexClass="z-[70]"
      />

      {/* Модальное окно правовой информации */}
      <LegalModal
        isOpen={isLegalModalOpen}
        onClose={() => setIsLegalModalOpen(false)}
        zIndexClass="z-[75]"
      />
    </>
  );
};
