import React, { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Switch } from "../ui/Switch";
import { soundManager } from "../../utils/audio";
import { musicManager } from "../../utils/musicManager";
import { triggerHaptic, setHapticsEnabled } from "../../utils/haptics";
import { safeLocalStorage } from "../../utils/storage";
import { APK_URL, isRemoteHostedApp } from "../../hooks/useAppUpdater";
import { useTranslation } from "../../i18n/context";
import { useAuthSafe, clearLocalAppData } from "../../contexts/AuthContext";
import { LoginModal } from "./LoginModal";
import { FeedbackModal } from "../feedback/FeedbackModal";
import { LegalModal } from "../legal/LegalModal";
import { Icons } from "../ui/Icons";
import { GAME_CONFIG } from "../../config/gameConfig";
import { buildBugReportText, copyTextToClipboard, type BugReportExtra } from "../../utils/bugReport";

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  bugReportContext?: BugReportExtra;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, bugReportContext }) => {
  const { t, lang, setLang } = useTranslation();
  const s = t.settings;
  const a = t.auth;
  const { isAnonymous, signOut } = useAuthSafe();
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [resetState, setResetState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [bugCopyState, setBugCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [bugFallbackText, setBugFallbackText] = useState<string | null>(null);
  const [isSfxEnabled, setIsSfxEnabled] = useState(soundManager.getSfxEnabled());
  const [isMusicEnabled, setIsMusicEnabled] = useState(musicManager.getEnabled());
  const [musicVolume, setMusicVolume] = useState(musicManager.getVolume());
  const [isHapticsEnabled, setIsHapticsEnabled] = useState(() => {
    return safeLocalStorage.getItem("crime_city_haptics") !== "false";
  });

  useEffect(() => {
    if (!isOpen) {
      setBugCopyState("idle");
      setBugFallbackText(null);
      return;
    }
    const sync = () => {
      setIsMusicEnabled(musicManager.getEnabled());
      setMusicVolume(musicManager.getVolume());
    };
    sync();
    return musicManager.subscribe(sync);
  }, [isOpen]);

  useEffect(() => {
    if (bugCopyState !== "copied") return;
    const timer = window.setTimeout(() => {
      setBugCopyState("idle");
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [bugCopyState]);

  const handleCopyBugReport = async () => {
    soundManager.play("tapMenu");
    const reportText = buildBugReportText(bugReportContext || { screen: "SETTINGS" });
    const copied = await copyTextToClipboard(reportText);
    if (copied) {
      setBugCopyState("copied");
      setBugFallbackText(null);
    } else {
      setBugCopyState("failed");
      setBugFallbackText(reportText);
    }
  };
  const [versionLabel, setVersionLabel] = useState<string>(GAME_CONFIG.VERSION);
  const legalBaseUrl = (import.meta.env.BASE_URL || "/detective-game/").replace(/\/?$/, "/");
  const legalLangHash = lang === "en" ? "#en" : "";

  useEffect(() => {
    if (!isOpen || !Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    let cancelled = false;
    void App.getInfo()
      .then((info) => {
        if (cancelled || !info?.version) return;
        setVersionLabel(info.build ? `${info.version} (${info.build})` : info.version);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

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
              <Switch
                checked={isSfxEnabled}
                ariaLabel={t.settings.sfx}
                onChange={() => {
                  triggerHaptic("selection");
                  const enabled = soundManager.toggleSfx();
                  setIsSfxEnabled(enabled);
                }}
              />
            </div>

            {/* Фоновая музыка + громкость */}
            <div className="flex flex-col px-3.5 py-3 gap-2.5 text-left">
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col items-start text-left min-w-0">
                  <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{t.settings.music}</span>
                  <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">{t.settings.musicDesc}</span>
                </div>
                <Switch
                  checked={isMusicEnabled}
                  ariaLabel={t.settings.music}
                  onChange={() => {
                    triggerHaptic("selection");
                    const enabled = musicManager.toggle();
                    setIsMusicEnabled(enabled);
                  }}
                />
              </div>
              <div className={`flex items-center gap-3 transition-opacity ${isMusicEnabled ? "opacity-100" : "opacity-45"}`}>
                <label
                  htmlFor="settings-music-volume"
                  className="text-[11px] text-zinc-400 shrink-0"
                >
                  {t.settings.musicVolume}
                </label>
                <input
                  id="settings-music-volume"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(musicVolume * 100)}
                  disabled={!isMusicEnabled}
                  aria-label={t.settings.musicVolume}
                  onChange={(e) => {
                    const nextVolume = Number(e.target.value) / 100;
                    const applied = musicManager.setVolume(nextVolume);
                    setMusicVolume(applied);
                  }}
                  className="flex-1 h-2 min-h-[28px] accent-blue-600 cursor-pointer disabled:cursor-not-allowed"
                />
                <span className="text-[11px] font-mono text-zinc-300 tabular-nums w-9 text-right shrink-0">
                  {Math.round(musicVolume * 100)}%
                </span>
              </div>
            </div>

            {/* Haptics */}
            <div className="flex items-center justify-between px-3.5 py-3 gap-3 text-left">
              <div className="flex flex-col items-start text-left min-w-0">
                <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">{t.settings.haptics}</span>
                <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">{t.settings.hapticsDesc}</span>
              </div>
              <Switch
                checked={isHapticsEnabled}
                ariaLabel={t.settings.haptics}
                onChange={() => {
                  const newVal = !isHapticsEnabled;
                  setIsHapticsEnabled(newVal);
                  setHapticsEnabled(newVal);
                  if (newVal) triggerHaptic("medium");
                }}
              />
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
                  className="min-h-[44px] min-w-[44px] px-3.5 rounded-neo-control border border-rose-500/30 bg-rose-950/20 hover:bg-rose-950/40 text-xs font-black uppercase tracking-wider text-rose-400 hover:text-rose-300 cursor-pointer shrink-0 touch-manipulation"
                >
                  {a.signOut}
                </Button>
              )}
            </div>

            {/* Сброс локальных данных */}
            <div className="flex flex-col px-3.5 py-3 gap-2.5 text-left">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex flex-col items-start text-left min-w-0 flex-1">
                  <span className="text-xs font-bold text-zinc-100 uppercase tracking-wider">
                    {s.localData}
                  </span>
                  <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                    {resetState === "done" ? s.localDataCleared : resetState === "failed" ? s.resetFailed : s.localDataDesc}
                  </span>
                </div>
                {!isResetConfirmOpen && (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      soundManager.play("tapMenu");
                      setIsResetConfirmOpen(true);
                      setResetState("idle");
                    }}
                    className="min-h-[44px] px-3 rounded-neo-control border border-rose-500/30 bg-rose-950/20 hover:bg-rose-950/40 text-[11px] font-bold uppercase tracking-wider text-rose-400 hover:text-rose-300 cursor-pointer shrink-0 touch-manipulation"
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
                      disabled={resetState === "busy"}
                      onClick={async () => {
                        setResetState("busy");
                        const cleared = await clearLocalAppData();
                        setIsResetConfirmOpen(false);
                        setResetState(cleared ? "done" : "failed");
                        if (cleared) window.location.reload();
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
                  <Icons.MessageSquare aria-hidden="true" className="w-3.5 h-3.5 text-blue-400 shrink-0" />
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
                  <Icons.Scale aria-hidden="true" className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider">
                    {s.info}
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                  {s.infoDesc}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                void handleCopyBugReport();
              }}
              className="w-full rounded-neo-card bg-background-surface/65 border border-white/[0.08] flex items-center justify-between gap-3 text-left min-h-[44px] px-3.5 py-2.5 cursor-pointer active:scale-[0.99] transition-colors touch-manipulation group hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <div className="flex items-center gap-2 min-w-0">
                {bugCopyState === "copied" ? (
                  <Icons.Check aria-hidden="true" className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                ) : (
                  <Icons.Clipboard aria-hidden="true" className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                )}
                <div className="flex flex-col items-start min-w-0">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-200 group-hover:text-white">
                    {s.reportBug}
                  </span>
                  <span className="text-[11px] text-zinc-400 leading-snug">
                    {bugCopyState === "copied"
                      ? s.reportBugCopied
                      : bugCopyState === "failed"
                        ? s.reportBugFailed
                        : s.reportBugDesc}
                  </span>
                </div>
              </div>
              {bugCopyState === "copied" && (
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400 shrink-0">
                  {s.reportBugCopied}
                </span>
              )}
            </button>

            {bugFallbackText && (
              <textarea
                readOnly
                aria-label={s.reportBug}
                value={bugFallbackText}
                onFocus={(e) => e.currentTarget.select()}
                rows={4}
                className="w-full rounded-neo-control bg-background-main border border-white/15 p-2.5 font-mono text-[11px] text-zinc-300 leading-snug focus:outline-none focus:ring-2 focus:ring-blue-500/70"
              />
            )}

            <div className="grid grid-cols-2 gap-2">
              <a
                href={`${legalBaseUrl}privacy.html${legalLangHash}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="settings-privacy-link"
                className="min-h-[44px] px-3 py-2 rounded-neo-control bg-background-surface/65 border border-white/[0.08] hover:border-blue-500/40 text-[11px] font-bold uppercase tracking-wider text-zinc-300 hover:text-white flex items-center justify-center text-center transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              >
                {s.privacyLink}
              </a>
              <a
                href={`${legalBaseUrl}terms.html${legalLangHash}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="settings-terms-link"
                className="min-h-[44px] px-3 py-2 rounded-neo-control bg-background-surface/65 border border-white/[0.08] hover:border-blue-500/40 text-[11px] font-bold uppercase tracking-wider text-zinc-300 hover:text-white flex items-center justify-center text-center transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
              >
                {s.termsLink}
              </a>
            </div>

            <div className="text-center pt-1">
              <span className="text-[11px] font-mono text-zinc-400 tracking-wider">
                v{versionLabel}
                {!(Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android" && isRemoteHostedApp()) && (
                  <a className="ml-3 text-blue-400 underline focus:ring-2" href={APK_URL}>
                    {lang === "ru" ? "Скачать APK для Android TV" : "Download Android TV APK"}
                  </a>
                )}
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
        bugReportContext={bugReportContext}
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
