import React from "react";
import type { UserProfile } from "../../types/profile";
import { Icons } from "../ui/Icons";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import { useAuthSafe } from "../../contexts/AuthContext";
import { useTranslation } from "../../i18n/context";

export interface LobbyHeaderProps {
  title?: string;
  profile: UserProfile;
  onOpenProfile: () => void;
  onOpenDevPanel?: () => void;
  onOpenSettings: () => void;
  onOpenLogin?: () => void;
}

export const LobbyHeader: React.FC<LobbyHeaderProps> = ({
  profile,
  onOpenProfile,
  onOpenDevPanel,
  onOpenSettings,
  onOpenLogin,
}) => {
  const { isAnonymous } = useAuthSafe();
  const { t } = useTranslation();
  const h = t?.lobbyHeader || {
    profileTitle: "Профиль игрока",
    openDevPanel: "Открыть Dev-панель",
    settings: "Настройки",
    signIn: "Войти",
    defaultRank: "Стажёр",
  };

  return (
    <header className="flex items-center justify-end shrink-0 py-1.5 xl:py-2.5 px-3 [@media(max-width:349px)]:px-2 sm:px-6 lg:px-10 border-b border-white/[0.06] w-full max-w-full bg-zinc-950/40 backdrop-blur-md z-30">
      {/* Правая группа: Профиль, баланс, настройки */}
      <div className="flex items-center gap-2.5 [@media(max-width:349px)]:gap-1 sm:gap-3 shrink-0 ml-auto">
        {/* Profile Button */}
        {(() => {
          const avatarKey = profile.avatarId || profile.avatar || 'c1';
          const validPortraitId = avatarKey && avatarKey.startsWith('c') ? avatarKey : 'c1';
          const portraitUrl = getCharacterPortraitPath(validPortraitId);

          return (
            <button
              onClick={onOpenProfile}
              className="h-10 min-h-11 sm:min-h-0 flex items-center gap-2 sm:gap-neo-inline px-2.5 sm:px-3 rounded-neo-pill bg-background-surface/40 backdrop-blur-sm border border-white/5 hover:border-white/10 hover:bg-background-surface/60 transition cursor-pointer touch-manipulation shadow-sm active:scale-95 group text-left shrink-0"
              title={h.profileTitle}
            >
              <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-neo-pill bg-zinc-950/80 border border-white/10 flex items-center justify-center text-xs sm:text-sm shrink-0 overflow-hidden">
                {portraitUrl ? (
                  <img src={portraitUrl} alt={h.profileTitle} className="w-full h-full object-cover" />
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-zinc-400">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                )}
              </div>
              <div className="flex flex-col leading-none justify-center">
                <span className="text-[10px] sm:text-xs font-black tracking-wider text-zinc-200 uppercase group-hover:text-white transition truncate max-w-[65px] sm:max-w-[120px]">
                  {profile.agentName || profile.nickname}
                </span>
                <span className="text-[8px] sm:text-[9px] font-mono text-zinc-500 tracking-widest uppercase mt-0.5">
                  {profile.rank || h.defaultRank}
                </span>
              </div>
            </button>
          );
        })()}

        {/* Dev Panel Cash Pill (кликабелен только в DEV-режиме) */}
        <div
          onClick={import.meta.env.DEV ? onOpenDevPanel : undefined}
          className={`h-10 px-2.5 sm:px-3.5 rounded-neo-pill bg-background-surface/40 backdrop-blur-sm border border-white/5 flex items-center gap-1.5 shadow-sm shrink-0 ${
            import.meta.env.DEV
              ? "hover:border-amber-500/30 hover:bg-background-surface/60 cursor-pointer transition active:scale-95"
              : ""
          }`}
          title={import.meta.env.DEV ? h.openDevPanel : undefined}
        >
          <Icons.Coin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-zinc-100 font-mono text-[11px] sm:text-xs font-bold leading-none">{profile.cash.toLocaleString()}</span>
        </div>

        {/* Login Pill (if anonymous) */}
        {isAnonymous && onOpenLogin && (
          <button
            onClick={onOpenLogin}
            className="h-10 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0 px-3 sm:px-3.5 rounded-neo-pill bg-background-surface/40 backdrop-blur-sm border border-white/5 hover:border-accent-primary/30 hover:bg-background-surface/60 text-accent-primary hover:text-blue-300 text-[10px] sm:text-xs font-mono font-bold uppercase transition cursor-pointer touch-manipulation shadow-sm active:scale-95 flex items-center justify-center shrink-0"
            title={h.signIn}
          >
            {h.signIn}
          </button>
        )}

        {/* Settings Cog Button */}
        <button
          onClick={onOpenSettings}
          aria-label={h.settings}
          className="w-10 h-10 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0 rounded-neo-pill bg-background-surface/40 backdrop-blur-sm border border-white/5 hover:border-white/10 hover:bg-background-surface/60 flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer touch-manipulation shadow-sm active:scale-95 focus:outline-none focus:ring-2 focus:ring-accent-primary/30 shrink-0"
          title={h.settings}
        >
          <Icons.Settings className="w-4 h-4 xl:w-5 xl:h-5" />
        </button>
      </div>
    </header>
  );
};
